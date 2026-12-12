// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
import React, { type FC, type PropsWithChildren, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { currentSettings as userSettings } from 'scripts/settings/userSettings';
import Events, { type Event } from 'utils/events';

import { useApi } from './useApi';

interface UserSettings {
    customCss?: string
    disableCustomCss: boolean
    theme?: string
    dashboardTheme?: string
    dateTimeLocale?: string
    language?: string
}

// NOTE: This is an incomplete list of only the settings that are currently being used
const UserSettingField = {
    // Custom CSS
    CustomCss: 'customCss',
    DisableCustomCss: 'disableCustomCss',
    // Theme settings
    Theme: 'appTheme',
    DashboardTheme: 'dashboardTheme',
    // Locale settings
    DateTimeLocale: 'datetimelocale',
    Language: 'language'
};

const UserSettingsContext = createContext<UserSettings>({
    disableCustomCss: false
});

export const useUserSettings = () => useContext(UserSettingsContext);

export const UserSettingsProvider: FC<PropsWithChildren<unknown>> = ({ children }) => {
    // Start from what the settings store holds now. Starting from empty values and filling them in the
    // effect below changed the context one commit after the first render and re-rendered the whole app.
    const [ customCss, setCustomCss ] = useState<string | undefined>(() => userSettings.customCss());
    const [ disableCustomCss, setDisableCustomCss ] = useState<boolean>(() => userSettings.disableCustomCss());
    const [ theme, setTheme ] = useState<string | undefined>(() => userSettings.theme());
    const [ dashboardTheme, setDashboardTheme ] = useState<string | undefined>(() => userSettings.dashboardTheme());
    const [ dateTimeLocale, setDateTimeLocale ] = useState<string | undefined>(() => userSettings.dateTimeLocale());
    const [ language, setLanguage ] = useState<string | undefined>(() => userSettings.language());

    const { user } = useApi();

    const context = useMemo<UserSettings>(() => ({
        customCss,
        disableCustomCss,
        theme,
        dashboardTheme,
        dateTimeLocale,
        locale: language
    }), [
        customCss,
        disableCustomCss,
        theme,
        dashboardTheme,
        dateTimeLocale,
        language
    ]);

    // Update the values of the user settings
    const updateUserSettings = useCallback(() => {
        setCustomCss(userSettings.customCss());
        setDisableCustomCss(userSettings.disableCustomCss());
        setTheme(userSettings.theme());
        setDashboardTheme(userSettings.dashboardTheme());
        setDateTimeLocale(userSettings.dateTimeLocale());
        setLanguage(userSettings.language());
    }, []);

    const onUserSettingsChange = useCallback((_e: Event, name?: string) => {
        if (name && Object.values(UserSettingField).includes(name)) {
            updateUserSettings();
        }
    }, [ updateUserSettings ]);

    // Handle user settings changes
    useEffect(() => {
        Events.on(userSettings, 'change', onUserSettingsChange);

        return () => {
            Events.off(userSettings, 'change', onUserSettingsChange);
        };
    }, [ onUserSettingsChange ]);

    // Update the settings if the user changes
    useEffect(() => {
        updateUserSettings();
    }, [ updateUserSettings, user ]);

    return (
        <UserSettingsContext.Provider value={context}>
            {children}
        </UserSettingsContext.Provider>
    );
};
