// SlopTank modification notice: added or changed by SlopTank on 2026-08-12, 2026-09-09, 2026-12-25.
import React, { StrictMode, useCallback, useState } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import { type Theme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Outlet, useLocation } from 'react-router-dom';

import AppBody from 'components/AppBody';
import CustomCss from 'components/CustomCss';
import ElevationScroll from 'components/ElevationScroll';
import ThemeCss from 'components/ThemeCss';
import { PUBLIC_PATHS } from 'components/router/appRouter';
import { useApi } from 'hooks/useApi';
import { useIsVideoOsdMounted } from 'hooks/useVideoOsdPresence';

import AppToolbar from './components/AppToolbar';
import VideoOsdToolbar from './components/AppToolbar/VideoOsdToolbar';
import AppDrawer from './components/drawers/AppDrawer';

import './AppOverrides.scss';

export const Component = () => {
    const [ isDrawerActive, setIsDrawerActive ] = useState(false);
    const { user } = useApi();
    const location = useLocation();
    // The chrome across the top of the screen is decided here and nowhere
    // else: over a playing video it is the OSD toolbar, which fades with the
    // playback controls, and everywhere else it is the navigation toolbar.
    const isVideoOsdMounted = useIsVideoOsdMounted();

    const isMediumScreen = useMediaQuery((t: Theme) => t.breakpoints.up('md'));
    // Below the medium width every signed-in page keeps its navigation in the
    // drawer, except the player and the public pages. Decided by exclusion so
    // that a new spelling of an address cannot silently drop the drawer.
    const isDrawerAvailable = !isMediumScreen && !isVideoOsdMounted
        && Boolean(user) && !PUBLIC_PATHS.includes(location.pathname);
    const isDrawerOpen = isDrawerActive && isDrawerAvailable;

    const onToggleDrawer = useCallback(() => {
        setIsDrawerActive(!isDrawerActive);
    }, [ isDrawerActive, setIsDrawerActive ]);

    return (
        <>
            <Box sx={{ position: 'relative', display: 'flex', height: '100%' }}>
                <StrictMode>
                    {isVideoOsdMounted ? (
                        <VideoOsdToolbar />
                    ) : (
                        <ElevationScroll elevate={false}>
                            <AppBar
                                position='fixed'
                                sx={{
                                    width: '100%',
                                    ml: 0
                                }}
                            >
                                <AppToolbar
                                    isDrawerAvailable={isDrawerAvailable}
                                    isDrawerOpen={isDrawerOpen}
                                    onDrawerButtonClick={onToggleDrawer}
                                />
                            </AppBar>
                        </ElevationScroll>
                    )}

                    {
                        isDrawerAvailable && (
                            <AppDrawer
                                open={isDrawerOpen}
                                onClose={onToggleDrawer}
                                onOpen={onToggleDrawer}
                            />
                        )
                    }
                </StrictMode>

                <Box
                    component='main'
                    sx={{
                        width: '100%',
                        flexGrow: 1
                    }}
                >
                    <AppBody>
                        <Outlet />
                    </AppBody>
                </Box>
            </Box>
            <ThemeCss />
            <CustomCss />
        </>
    );
};
