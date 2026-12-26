// Mirrors config/tts_glossary.json for zero-FS Workers runtime
export const TTS_GLOSSARY: Record<string, string> = {
  NHTW: 'Ngân hàng Trung ương',
  NHNN: 'Ngân hàng Nhà nước',
  FED: 'Cục Dự trữ Liên bang Mỹ',
  Fed: 'Cục Dự trữ Liên bang Mỹ',
  XNK: 'xuất nhập khẩu',
  BĐS: 'bất động sản',
  CK: 'chứng khoán',
  KCN: 'khu công nghiệp',
  FDI: 'vốn đầu tư trực tiếp nước ngoài',
  GDP: 'tổng sản phẩm quốc nội',
  CPI: 'chỉ số giá tiêu dùng',
  BCT: 'Bộ Công Thương',
  UBCKNN: 'Ủy ban Chứng khoán Nhà nước',
  TPHCM: 'Thành phố Hồ Chí Minh',
  'TP.HCM': 'Thành phố Hồ Chí Minh',
  USD: 'đô la Mỹ',
  VND: 'Việt Nam đồng',
  VNĐ: 'Việt Nam đồng',
  ĐTC: 'đầu tư công',
  NSNN: 'ngân sách nhà nước',
  EU: 'Liên minh châu Âu',
  WTO: 'Tổ chức Thương mại Thế giới',
  CBAM: 'cơ chế điều chỉnh biên giới các-bon của châu Âu',
  LNST: 'lợi nhuận sau thuế',
  LNTT: 'lợi nhuận trước thuế',
};

export function detectAbbreviations(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  for (const abbr of Object.keys(TTS_GLOSSARY)) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${escaped}(?![0-9A-Za-zÀ-ỹ])`);
    if (re.test(text)) found.push(abbr);
  }
  if (/(?<![0-9A-Za-zÀ-ỹ])USD\/VND(?![0-9A-Za-zÀ-ỹ])/.test(text) && !found.includes('USD/VND')) {
    found.push('USD/VND');
  }
  return found;
}

export function expandAbbreviations(text: string): string {
  if (!text) return '';
  let out = String(text).replace(
    /(?<![0-9A-Za-zÀ-ỹ])USD\/VND(?![0-9A-Za-zÀ-ỹ])/g,
    'đô la Mỹ trên Việt Nam đồng',
  );
  const keys = Object.keys(TTS_GLOSSARY).sort((a, b) => b.length - a.length);
  for (const abbr of keys) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${escaped}(?![0-9A-Za-zÀ-ỹ])`, 'g');
    out = out.replace(re, TTS_GLOSSARY[abbr]);
  }
  return out;
}

export function maskSecret(val: string): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}
