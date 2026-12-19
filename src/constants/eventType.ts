// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-19.
/**
 * Custom event types.
 */
export enum EventType {
    HEADER_RENDERED = 'HEADER_RENDERED',
    SET_TABS = 'SET_TABS',
    SHOW_VIDEO_OSD = 'SHOW_VIDEO_OSD',
    /** The height in CSS pixels the video OSD controls cover at the bottom of the viewport; 0 when they are hidden. */
    VIDEO_OSD_INSET = 'VIDEO_OSD_INSET',
    THEME_CHANGE = 'THEME_CHANGE'
}
