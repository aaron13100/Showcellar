// SlopTank modification notice: added or changed by SlopTank on 2026-09-08, 2026-09-09, 2026-12-04, 2026-12-11.
import { showOpenError } from 'components/actionFailure/actionFailure';
import loading from 'components/loading/loading';
import globalize from 'lib/globalize';
import Dashboard, { pageIdOn } from 'utils/dashboard';
import { getParameterByName } from 'utils/url';
import Events from 'utils/events';
import { loadDynamicModule } from 'utils/dynamicImport';

function onListingsSubmitted() {
    Dashboard.navigate('dashboard/livetv');
}

function init(page, type, providerId) {
    return loadDynamicModule(() => import(`components/tvproviders/${type}`),
        `components/tvproviders/${type}`).then(({ default: ProviderFactory }) => {
        const instance = new ProviderFactory(page, providerId, {});
        Events.on(instance, 'submitted', onListingsSubmitted);
        return instance.init();
    });
}

function loadTemplate(page, type, providerId) {
    return loadDynamicModule(() => import(`components/tvproviders/${type}.template.html`),
        `components/tvproviders/${type}.template.html`).then(({ default: html }) => {
        page.querySelector('.providerTemplate').innerHTML = globalize.translateHtml(html);
        return init(page, type, providerId);
    });
}

pageIdOn('pageshow', 'liveTvGuideProviderPage', function () {
    loading.show();
    const providerId = getParameterByName('id');
    loadTemplate(this, getParameterByName('type'), providerId).catch(showOpenError);
});
