// SlopTank modification notice: added or changed by SlopTank on 2026-12-25.
import React, { FC } from 'react';

import ResponsiveDrawer, { ResponsiveDrawerProps } from 'components/ResponsiveDrawer';

import MainDrawerContent from './MainDrawerContent';

const AppDrawer: FC<ResponsiveDrawerProps> = ({
    open = false,
    onClose,
    onOpen
}) => (
    <ResponsiveDrawer
        open={open}
        onClose={onClose}
        onOpen={onOpen}
    >
        <MainDrawerContent />
    </ResponsiveDrawer>
);

export default AppDrawer;
