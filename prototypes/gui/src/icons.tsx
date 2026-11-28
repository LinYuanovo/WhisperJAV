import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { KubaiIconComponent, KubaiIconProps } from 'kubai-icons-react';
import ActivityIcon from 'kubai-icons-react/duotone/icons/activity';
import ArrowDownIcon from 'kubai-icons-react/duotone/icons/square-arrow-down';
import ArrowLeftIcon from 'kubai-icons-react/duotone/icons/square-arrow-left';
import ArrowRightIcon from 'kubai-icons-react/duotone/icons/square-arrow-right';
import DownloadIcon from 'kubai-icons-react/duotone/icons/download';
import AudioIcon from 'kubai-icons-react/duotone/icons/audio-lines';
import ChecksIcon from 'kubai-icons-react/duotone/icons/list-checks';
import HelpIcon from 'kubai-icons-react/duotone/icons/circle-help';
import FileAudioIcon from 'kubai-icons-react/duotone/icons/file-audio';
import FileCheckIcon from 'kubai-icons-react/duotone/icons/clipboard-check';
import FileTextIcon from 'kubai-icons-react/duotone/icons/file-text';
import FilmIcon from 'kubai-icons-react/duotone/icons/film';
import FolderIcon from 'kubai-icons-react/duotone/icons/folder-open';
import HeadphonesIcon from 'kubai-icons-react/duotone/icons/headphones';
import LayersIcon from 'kubai-icons-react/duotone/icons/layers';
import GridIcon from 'kubai-icons-react/duotone/icons/grid';
import MoonIcon from 'kubai-icons-react/duotone/icons/moon';
import PauseIcon from 'kubai-icons-react/duotone/icons/pause';
import PlayIcon from 'kubai-icons-react/duotone/icons/play';
import PlusIcon from 'kubai-icons-react/duotone/icons/circle-plus';
import RotateIcon from 'kubai-icons-react/duotone/icons/rotate-ccw';
import SaveIcon from 'kubai-icons-react/duotone/icons/save';
import SettingsIcon from 'kubai-icons-react/duotone/icons/settings';
import SlidersIcon from 'kubai-icons-react/duotone/icons/sliders';
import SparklesIcon from 'kubai-icons-react/duotone/icons/sparkles';
import StopIcon from 'kubai-icons-react/duotone/icons/stop';
import SunIcon from 'kubai-icons-react/duotone/icons/sun';
import TrashIcon from 'kubai-icons-react/duotone/icons/trash';
import UploadIcon from 'kubai-icons-react/duotone/icons/upload';
import CloseIcon from 'kubai-icons-react/duotone/icons/circle-x';
import ClockIcon from 'kubai-icons-react/duotone/icons/clock';
import CopyIcon from 'kubai-icons-react/duotone/icons/copy';
import InfoIcon from 'kubai-icons-react/duotone/icons/info';
import SearchIcon from 'kubai-icons-react/duotone/icons/search';
import WarningIcon from 'kubai-icons-react/duotone/icons/triangle-alert';

const IconMotion = createContext(true);
export function IconMotionProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <IconMotion.Provider value={enabled}>{children}</IconMotion.Provider>;
}

// 图标统一采用双色；默认静态，操作控件显式跟随父元素的悬停与焦点。
function icon(Component: KubaiIconComponent) {
  return function Icon({ trigger = 'none', hover, ...props }: KubaiIconProps) {
    const motionEnabled = useContext(IconMotion);
    return <Component {...props} trigger={motionEnabled ? trigger : 'none'} hover={motionEnabled ? hover : false} />;
  };
}
export type AppIcon = ReturnType<typeof icon>;
export const Activity = icon(ActivityIcon);
export const ArrowDown = icon(ArrowDownIcon);
export const ArrowLeft = icon(ArrowLeftIcon);
export const ArrowRight = icon(ArrowRightIcon);
export const ArrowDownToLine = icon(DownloadIcon);
export const AudioLines = icon(AudioIcon);
export const CheckCheck = icon(ChecksIcon);
export const CircleHelp = icon(HelpIcon);
export const FileAudio2 = icon(FileAudioIcon);
export const FileCheck2 = icon(FileCheckIcon);
export const FileText = icon(FileTextIcon);
export const Film = icon(FilmIcon);
export const FolderOpen = icon(FolderIcon);
export const Headphones = icon(HeadphonesIcon);
export const Layers3 = icon(LayersIcon);
export const LayoutGrid = icon(GridIcon);
export const Moon = icon(MoonIcon);
export const Pause = icon(PauseIcon);
export const Play = icon(PlayIcon);
export const Plus = icon(PlusIcon);
export const RotateCcw = icon(RotateIcon);
export const Save = icon(SaveIcon);
export const Settings2 = icon(SettingsIcon);
export const SlidersHorizontal = icon(SlidersIcon);
export const Sparkles = icon(SparklesIcon);
export const Square = icon(StopIcon);
export const Sun = icon(SunIcon);
export const Trash2 = icon(TrashIcon);
export const Upload = icon(UploadIcon);
export const Clock3 = icon(ClockIcon);
export const Copy = icon(CopyIcon);
export const Info = icon(InfoIcon);
export const Search = icon(SearchIcon);
export const TriangleAlert = icon(WarningIcon);
export const XCircle = icon(CloseIcon);

// 控件标记只保留形状，避免与按钮、复选框自身的底色叠加。
function controlMark(path: string) {
  return function ControlMark({ size = 16, className }: { size?: number; className?: string }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={path} /></svg>;
  };
}
export const Check = controlMark('M5 12l4 4L19 6');
export const ChevronDown = controlMark('m6 9 6 6 6-6');
export const ChevronRight = controlMark('m9 6 6 6-6 6');
export const X = controlMark('m6 6 12 12M18 6 6 18');
