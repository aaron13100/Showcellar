// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-20.
import { showActionError } from 'components/actionFailure/actionFailure';
import loading from 'components/loading/loading';
import { loadView } from 'components/viewLoad/viewLoad';
import toast from 'components/toast/toast';
import globalize from 'lib/globalize';
import { ServerConnections } from 'lib/jellyfin-apiclient';
import { saveStartupAdministrator } from 'apps/wizard/startupApi';
import Dashboard from 'utils/dashboard';

import 'styles/dashboard.scss';
import 'elements/emby-input/emby-input';
import 'elements/emby-button/emby-button';

function nextWizardPage() {
    Dashboard.navigate('wizard/library')
        .catch(err => {
            console.error('[Wizard > User] error navigating to library setup', err);
        });
}

function onUpdateUserComplete(result) {
    console.debug('[Wizard > User] user update complete:', result);
    loading.hide();
    nextWizardPage();
}

function submit(form) {
    loading.show();
    const apiClient = ServerConnections.currentApiClient();
    // The account goes through the wizard adapter so the finish step can sign this person in.
    saveStartupAdministrator(apiClient, {
        Name: form.querySelector('#txtUsername').value.trim(),
        Password: form.querySelector('#txtManualPassword').value
    })
        .then(onUpdateUserComplete)
        // The adapter wraps the HTTP failure; the action error reads the status from the response itself.
        .catch(error => showActionError(error.cause ?? error));
}

function onSubmit(e) {
    const form = this;

    if (form.querySelector('#txtManualPassword').value != form.querySelector('#txtPasswordConfirm').value) {
        toast(globalize.translate('PasswordMatchError'));
    } else {
        submit(form);
    }

    e.preventDefault();
    return false;
}

function onViewShow() {
    loading.show();
    const page = this;
    const apiClient = ServerConnections.currentApiClient();
    loadView({
        view: page.querySelector('.wizardUserForm').parentElement,
        request: apiClient.getJSON(apiClient.getUrl('Startup/User')),
        render: user => {
            page.querySelector('#txtUsername').value = user.Name || '';
            page.querySelector('#txtManualPassword').value = user.Password || '';
        },
        retry: () => onViewShow.call(page)
    });
}

export default function (view) {
    view.querySelector('.wizardUserForm').addEventListener('submit', onSubmit);
    view.addEventListener('viewshow', function () {
        document.querySelector('.skinHeader').classList.add('noHomeButtonHeader');
    });
    view.addEventListener('viewhide', function () {
        document.querySelector('.skinHeader').classList.remove('noHomeButtonHeader');
    });
    view.addEventListener('viewshow', onViewShow);
}
