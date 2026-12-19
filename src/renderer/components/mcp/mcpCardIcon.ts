const verifiedConnectorIcons = new Set([
  'connector-icons/baidu-drive.png',
  'connector-icons/connector-dingtalk.png',
  'connector-icons/connector-feishu.png',
  'connector-icons/connector-github.png',
  'connector-icons/connector-wecom.png',
  'connector-icons/netease-mail.png',
  'connector-icons/notion-oauth.png',
  'connector-icons/pkulaw.svg',
  'connector-icons/qichacha.png',
  'connector-icons/tdx.png',
]);

export const canRenderMcpIconAsset = (icon?: string): boolean => {
  const normalizedIcon = icon?.trim();
  if (!normalizedIcon) return false;
  const normalizedLocalIcon = normalizedIcon.replace(/^\/+/, '');
  if (!normalizedLocalIcon.startsWith('connector-icons/')) return true;
  return verifiedConnectorIcons.has(normalizedLocalIcon);
};

export const normalizeMcpIconSource = (icon: string): string => (
  icon.trim().replace(/^\/+/, '')
);
