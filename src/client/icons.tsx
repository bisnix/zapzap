import type { ComponentChildren } from 'preact'

const Line = ({ children, width = 1.8 }: { children: ComponentChildren; width?: number }) =>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{children}</svg>

export const Logo = () => <span class="logo"><span class="logo-tile"><Line width={3.2}><path d="M4 18.5 10.5 12 4 5.5M12.5 18.5 19 12 12.5 5.5" /></Line></span>zapzap</span>
export const GoogleIcon = () => <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.2 5.2C37.1 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>
export const SearchIcon = () => <Line><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Line>
export const GearIcon = () => <Line><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></Line>
export const LinkIcon = () => <Line><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1" /></Line>
export const NoteIcon = () => <Line><path d="M5 6h14M5 11h14M5 16h8" /></Line>
export const ImageIcon = () => <Line><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 18 5-5 4 4 3-3 4 4" /></Line>
export const CopyIcon = () => <Line><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Line>
export const CheckIcon = () => <Line width={2.2}><path d="M4 12.5l5 5L20 6.5" /></Line>
export const EditIcon = () => <Line><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.500 4 4" /></Line>
export const MoreIcon = () => <Line><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3" /></Line>
export const TrashIcon = () => <Line><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></Line>
export const BookmarkIcon = () => <Line><path d="M6 4h12v17l-6-4-6 4z" /></Line>
export const RestoreIcon = () => <Line><path d="M4 9h11a5 5 0 0 1 0 10H9" /><path d="m8 5-4 4 4 4" /></Line>
export const OpenIcon = () => <Line><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M20 14v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" /></Line>
export const SelectIcon = () => <Line><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></Line>
export const SelectAllIcon = () => <Line><path d="m3 12 4 4L15 8" /><path d="m11 15 1 1 9-9" /></Line>
export const TagIcon = () => <Line><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><path d="M7.5 7.5h.01" stroke-width="3" /></Line>
export const XIcon = () => <Line><path d="M6 6l12 12M18 6 6 18" /></Line>
export const SendIcon = () => <Line width={2.2}><path d="M12 20V5" /><path d="m5.5 11.5 6.5-6.5 6.5 6.5" /></Line>
export const PasteIcon = () => <Line><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4a3 3 0 0 1 6 0" /><path d="M9 11h6M9 15h4" /></Line>
export const DownloadIcon = () => <Line><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 21h16" /></Line>
export const BackIcon = () => <Line><path d="m14 6-6 6 6 6" /></Line>
export const NextIcon = () => <Line><path d="m10 6 6 6-6 6" /></Line>
export const PlusIcon = () => <Line width={2.2}><path d="M12 5v14M5 12h14" /></Line>
export const LaptopIcon = () => <Line><rect x="4" y="5" width="16" height="11" rx="2" /><path d="M2 20h20" /></Line>
export const PhoneIcon = () => <Line><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></Line>
export const HomeIcon = () => <Line><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /></Line>
export const LogOutIcon = () => <Line><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></Line>
