// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { showActionError } from 'components/actionFailure/actionFailure';
import toast from 'components/toast/toast';
import globalize from 'lib/globalize';

import type { DisplaySettingsValues } from '../types/displaySettingsValues';
import { useDisplaySettings } from './useDisplaySettings';

type UpdateField = {
    name: keyof DisplaySettingsValues;
    value: string | boolean;
};

export function useDisplaySettingForm() {
    const [urlParams] = useSearchParams();
    const {
        displaySettings,
        error,
        loading,
        reload,
        saveDisplaySettings
    } = useDisplaySettings({ userId: urlParams.get('userId') });
    const [formValues, setFormValues] = useState<DisplaySettingsValues>();

    useEffect(() => {
        if (!loading && displaySettings && !formValues) {
            setFormValues(displaySettings);
        }
    }, [formValues, loading, displaySettings]);

    const updateField = useCallback(({ name, value }: UpdateField) => {
        if (formValues) {
            setFormValues({
                ...formValues,
                [name]: value
            });
        }
    }, [formValues, setFormValues]);

    const submitChanges = useCallback(async () => {
        if (formValues) {
            try {
                await saveDisplaySettings(formValues);
                toast(globalize.translate('SettingsSaved'));
            } catch (saveError) {
                void showActionError(saveError);
            }
        }
    }, [formValues, saveDisplaySettings]);

    return {
        error,
        loading,
        reload,
        values: formValues,
        submitChanges,
        updateField
    };
}
