// Zero-dependency YouTube Data API v3 Shorts publisher (OAuth 2.0 + resumable upload).
import fs from 'node:fs';

const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (multiple of 256 KB required by YouTube resumable API)

export function getYouTubeAuthUrl({ clientId, redirectUri, state = 'vn-news-shorts' }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeYouTubeCode({ clientId, clientSecret, redirectUri, code }) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data = await resp.json();
  if (!resp.ok || data.error) {
    throw new Error(`YouTube OAuth exchange failed: ${data.error_description || data.error || resp.status}`);
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_in: data.expires_in || 3600,
  };
}

export async function refreshYouTubeToken({ clientId, clientSecret, refreshToken }) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await resp.json();
  if (!resp.ok || data.error) {
    throw new Error(`YouTube token refresh failed: ${data.error_description || data.error || resp.status}`);
  }
  return {
    access_token: data.access_token,
    expires_in: data.expires_in || 3600,
  };
}

export async function uploadToYouTubeShorts({
  filePath,
  accessToken,
  title,
  description = '',
  tags = ['kinh te viet nam', 'vnindex', 'tin tuc', 'shorts'],
  privacyStatus = 'private',
  publishAt = '',
  onProgress = null,
}) {
  if (!fs.existsSync(filePath)) throw new Error(`Không tìm thấy file video: ${filePath}`);
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  if (fileSize < 1024) throw new Error(`File video quá nhỏ (${fileSize} bytes)`);

  const safeTitle = String(title || 'TRÀ ĐÁ KINH TẾ').trim().slice(0, 100);
  const safePrivacy = publishAt ? 'private' : (['private', 'unlisted', 'public'].includes(privacyStatus) ? privacyStatus : 'private');
  const statusObj = {
    privacyStatus: safePrivacy,
    selfDeclaredMadeForKids: false,
  };
  if (publishAt) statusObj.publishAt = new Date(publishAt).toISOString();

  const initResp = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(fileSize),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify({
      snippet: {
        title: safeTitle,
        description: String(description || '').slice(0, 5000),
        tags: Array.isArray(tags) ? tags.slice(0, 15) : [],
        categoryId: '25', // News & Politics
        defaultLanguage: 'vi',
        defaultAudioLanguage: 'vi',
      },
      status: statusObj,
    }),
  });

  if (!initResp.ok) {
    const errTxt = await initResp.text();
    throw new Error(`YouTube init upload lỗi (${initResp.status}): ${errTxt.slice(0, 260)}`);
  }
  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube không trả resumable upload URL (Location header).');

  const fd = fs.openSync(filePath, 'r');
  try {
    let offset = 0;
    let finalData = null;
    while (offset < fileSize) {
      const length = Math.min(CHUNK_SIZE, fileSize - offset);
      const buf = Buffer.allocUnsafe(length);
      fs.readSync(fd, buf, 0, length, offset);
      const end = offset + length - 1;
      const putResp = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(length),
          'Content-Range': `bytes ${offset}-${end}/${fileSize}`,
        },
        body: buf,
      });

      if (putResp.status === 308) {
        offset += length;
        if (onProgress) onProgress(Math.round((offset / fileSize) * 100));
        continue;
      }
      if (putResp.ok) {
        finalData = await putResp.json();
        offset = fileSize;
        if (onProgress) onProgress(100);
        break;
      }
      const errTxt = await putResp.text();
      throw new Error(`YouTube chunk upload lỗi (${putResp.status}): ${errTxt.slice(0, 260)}`);
    }

    const videoId = finalData?.id || '';
    if (!videoId) throw new Error('YouTube upload hoàn tất nhưng không trả videoId.');
    return {
      videoId,
      url: `https://youtube.com/shorts/${videoId}`,
      studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
      privacyStatus: safePrivacy,
    };
  } finally {
    fs.closeSync(fd);
  }
}
