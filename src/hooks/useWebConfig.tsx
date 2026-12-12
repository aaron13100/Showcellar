// SlopTank modification notice: added or changed by SlopTank on 2026-09-08, 2026-09-09, 2026-12-13.
import React, { type FC, type PropsWithChildren, createContext, useContext, useEffect, useState } from 'react';

import type { WebConfig } from '../types/webConfig';
import defaultConfig from '../config.json';
import { getConfig, getLoadedConfig } from '../scripts/settings/webSettings';

export const WebConfigContext = createContext<WebConfig>(defaultConfig);
export const useWebConfig = () => useContext(WebConfigContext);

export const WebConfigProvider: FC<PropsWithChildren<unknown>> = ({ children }) => {
    // Start from the config startup already loaded: starting from the defaults and replacing them
    // in an effect re-rendered the whole app one commit after its first render.
    const [ config, setConfig ] = useState<WebConfig>(() => getLoadedConfig() ?? defaultConfig);

    useEffect(() => {
        getConfig()
            .then(configData => setConfig(configData))
            .catch(err => {
                console.warn('[WebConfigProvider] failed to load config', err);
            });
    }, [ setConfig ]);

    return (
        <WebConfigContext.Provider value={config}>
            {children}
        </WebConfigContext.Provider>
    );
};
