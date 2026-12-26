// Zero-dependency TikTok Content Posting API v2 publisher (Inbox/Draft + Direct Post).
import fs from 'node:fs';

const MIN_CHUNK_BYTES = 5 * 1024 * 1024;      // 5 MB minimum per TikTok spec
const DEFAULT_CHUNK_BYTES = 10 * 1024 * 1024; // 10 MB standard chunk (within 5–64 MB)

export function computeTikTokChunks(videoSize) {
  const total = Number(videoSize);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error(`videoSize không hợp lệ: ${videoSize}`);
  }
  if (total < DEFAULT_CHUNK_BYTES) {
    return {
      chunkSize: total,
      totalChunkCount: 1,
      ranges: [{ index: 0, start: 0, end: total - 1, length: total }],
    };
  }
  // TikTok spec: total_chunk_count = floor(video_size / chunk_size); final chunk absorbs trailing bytes (<= 128 MB)
  const chunkSize = Math.max(MIN_CHUNK_BYTES, DEFAULT_CHUNK_BYTES);
  const totalChunkCount = Math.floor(total / chunkSize);
  const ranges = [];
  for (let i = 0; i < totalChunkCount; i++) {
    const start = i * chunkSize;
    const isLast = i === totalChunkCount - 1;
    const end = isLast ? total - 1 : start + chunkSize - 1;
    ranges.push({ index: i, start, end, length: end - start + 1 });
  }
  return { chunkSize, totalChunkCount, ranges };
}

export function getTikTokAuthUrl({
  clientKey,
  redirectUri,
  state = 'vn-news-shorts',
  scopes = 'video.upload,video.publish',
}) {
  const params = new URLSearchParams({
    client_key: clientKey,
    response_type: 'code',
    scope: scopes,
    redirect_uri: redirectUri,
    state,
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
}

export async function exchangeTikTokCode({ clientKey, clientSecret, redirectUri, code }) {
  const resp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || data.error) {
    throw new Error(`TikTok OAuth exchange failed: ${data.error_description || data.error || resp.status}`);
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    open_id: data.open_id || '',
    expires_in: data.expires_in || 86400,
  };
}

export async function refreshTikTokToken({ clientKey, clientSecret, refreshToken }) {
  const resp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || data.error) {
    throw new Error(`TikTok token refresh failed: ${data.error_description || data.error || resp.status}`);
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || refreshToken,
    open_id: data.open_id || '',
    expires_in: data.expires_in || 86400,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function uploadToTikTok({
  filePath,
  accessToken,
  mode = 'inbox',
  title = '',
  privacyLevel = 'SELF_ONLY',
  disableDuet = false,
  disableComment = false,
  disableStitch = false,
  onProgress = null,
}) {
  if (!fs.existsSync(filePath)) throw new Error(`Không tìm thấy file video: ${filePath}`);
  const videoSize = fs.statSync(filePath).size;
  const { chunkSize, totalChunkCount, ranges } = computeTikTokChunks(videoSize);

  const isDirect = mode === 'direct';
  const initUrl = isDirect
    ? 'https://open.tiktokapis.com/v2/post/publish/video/init/'
    : 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';

  const payload = isDirect
    ? {
        post_info: {
          title: String(title || '').slice(0, 2200),
          privacy_level: privacyLevel,
          disable_duet: Boolean(disableDuet),
          disable_comment: Boolean(disableComment),
          disable_stitch: Boolean(disableStitch),
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: videoSize,
          chunk_size: chunkSize,
          total_chunk_count: totalChunkCount,
        },
      }
    : {
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: videoSize,
          chunk_size: chunkSize,
          total_chunk_count: totalChunkCount,
        },
      };

  const initResp = await fetch(initUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(payload),
  });
  const initData = await initResp.json();
  if (!initResp.ok || (initData.error && initData.error.code && initData.error.code !== 'ok')) {
    const code = initData?.error?.code || initResp.status;
    const msg = initData?.error?.message || 'Unknown error';
    throw new Error(`TikTok init lỗi (${code}): ${msg}`);
  }

  const publishId = initData?.data?.publish_id || '';
  const uploadUrl = initData?.data?.upload_url || '';
  if (!uploadUrl || !publishId) throw new Error('TikTok không trả publish_id / upload_url.');

  const fd = fs.openSync(filePath, 'r');
  try {
    for (const r of ranges) {
      const buf = Buffer.allocUnsafe(r.length);
      fs.readSync(fd, buf, 0, r.length, r.start);
      const putResp = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(r.length),
          'Content-Range': `bytes ${r.start}-${r.end}/${videoSize}`,
        },
        body: buf,
      });
      if (!putResp.ok && putResp.status !== 201 && putResp.status !== 206) {
        const errTxt = await putResp.text();
        throw new Error(`TikTok chunk ${r.index + 1}/${totalChunkCount} lỗi (${putResp.status}): ${errTxt.slice(0, 220)}`);
      }
      if (onProgress) onProgress(Math.round(((r.end + 1) / videoSize) * 100));
    }
  } finally {
    fs.closeSync(fd);
  }

  // Poll status up to 10 times (2s interval)
  let status = 'PROCESSING_UPLOAD';
  let message = isDirect ? 'Đang xử lý đăng bài lên TikTok...' : 'Đang đẩy video vào Nháp / Inbox TikTok...';
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    try {
      const stResp = await fetch('https://open.tiktokapis.com/v2/post/publish/status/fetch/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({ publish_id: publishId }),
      });
      const stData = await stResp.json();
      const s = stData?.data?.status;
      if (s) status = s;
      if (s === 'SEND_TO_USER_INBOX') {
        message = 'Đã gửi vào mục Inbox / Nháp trên app TikTok — mở điện thoại bấm đăng!';
        break;
      }
      if (s === 'PUBLISH_COMPLETE') {
        message = 'Đã đăng thành công lên TikTok!';
        break;
      }
      if (s === 'FAILED') {
        const reason = stData?.data?.fail_reason || 'Unknown reason';
        throw new Error(`TikTok xử lý thất bại: ${reason}`);
      }
    } catch (pollErr) {
      if (String(pollErr.message).includes('TikTok xử lý thất bại')) throw pollErr;
    }
  }

  return { publishId, mode, status, message };
}
