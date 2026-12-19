// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-13, 2026-12-14, 2026-12-19.
// Regression (t_261211_083602_029): outside the library views, a failed request
// left the full-page spinner up forever and told the viewer nothing.
import { createMemoryHistory } from 'history';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Before every screen, as the app build does it.
import 'components/actionFailure/appGlobals';
import 'components/actionFailure/alertPresenter';
// Next, as in the app's entry point: Dashboard needs it already loaded.
import { ServerConnections } from 'lib/jellyfin-apiclient';
import Networking from 'apps/dashboard/controllers/networking';
import networkingHtml from 'apps/dashboard/controllers/networking.html';
import guideProviderHtml from 'apps/dashboard/controllers/livetvguideprovider.html';
import WizardRemote from 'apps/wizard/controllers/remote';
import wizardRemoteHtml from 'apps/wizard/controllers/remote/index.html';
import WizardSettings from 'apps/wizard/controllers/settings';
import wizardSettingsHtml from 'apps/wizard/controllers/settings/index.html';
import WizardUser from 'apps/wizard/controllers/user';
import wizardUserHtml from 'apps/wizard/controllers/user/index.html';
import { REASON, SERVER_ID, startRefusingServer } from 'components/actionFailure/refusingServer';
import { appRouter } from 'components/router/appRouter';
import shortcuts from 'components/shortcuts';
import globalize from 'lib/globalize';
import dom from 'utils/dom';
import { loadDynamicModule } from 'utils/dynamicImport';
import ChannelMapper from 'components/channelMapper/channelMapper';
import CollectionEditor from 'components/collectionEditor/collectionEditor';
import DirectoryBrowser from 'components/directorybrowser/directorybrowser';
import DisplaySettings from 'components/displaySettings/displaySettings';
import HomeScreenSettings from 'components/homeScreenSettings/homeScreenSettings';
import imageDownloader from 'components/imageDownloader/imageDownloader';
import imageEditor from 'components/imageeditor/imageeditor';
import imageUploader from 'components/imageUploader/imageUploader';
import itemIdentifier from 'components/itemidentifier/itemidentifier';
import itemMediaInfo from 'components/itemMediaInfo/itemMediaInfo';
import loading from 'components/loading/loading';
import lyricsEditor from 'components/lyricseditor/lyricseditor';
import lyricsUploader from 'components/lyricsuploader/lyricsuploader';
import metadataEditor from 'components/metadataEditor/metadataEditor';
import { startMultiSelect } from 'components/multiSelect/multiSelect';
import { show as showPlayerMenu } from 'components/playback/playerSelectionMenu';
import 'components/playback/playbackmanager';
import PlaybackSettings from 'components/playbackSettings/playbackSettings';
import recordingCreator from 'components/recordingcreator/recordingcreator';
import recordingEditor from 'components/recordingcreator/recordingeditor';
import RecordingFields from 'components/recordingcreator/recordingfields';
import recordingHelper from 'components/recordingcreator/recordinghelper';
import seriesRecordingEditor from 'components/recordingcreator/seriesrecordingeditor';
import subtitleEditor from 'components/subtitleeditor/subtitleeditor';
import { SubtitleSettings } from 'components/subtitlesettings/subtitlesettings';
import subtitleUploader from 'components/subtitleuploader/subtitleuploader';
import TunerPicker from 'components/tunerPicker';
import SchedulesDirect from 'components/tvproviders/schedulesdirect';
import schedulesDirectHtml from 'components/tvproviders/schedulesdirect.template.html';
import XmlTv from 'components/tvproviders/xmltv';
import xmlTvHtml from 'components/tvproviders/xmltv.template.html';
import EditItemMetadata from 'controllers/edititemmetadata';
import editItemMetadataHtml from 'controllers/edititemmetadata.html';
import ItemDetails from 'controllers/itemDetails';
import itemDetailsHtml from 'controllers/itemDetails/index.html';
import SelectServer from 'controllers/session/selectServer';
import selectServerHtml from 'controllers/session/selectServer/index.html';
import { pluginManager } from 'components/pluginManager';
import { BookPlayer } from 'plugins/bookPlayer/plugin';
import { setCurrentItemId } from 'scripts/editorsidebar';
import { UserSettings } from 'scripts/settings/userSettings';

import 'apps/dashboard/controllers/livetvguideprovider';

// The app shell from index.html: scripts/libraryMenu reads it when imported.
vi.hoisted(() => {
    document.head.innerHTML = '<meta id="themeColor" name="theme-color">';
    document.body.innerHTML = '<div class="mainDrawerHandle"></div><div class="skinHeader"></div><div class="mainDrawer hide"><div class="scrollContainer mainDrawer-scrollContainer"></div></div>';
});

// A loaded host can be slow to draw; the checks themselves wait on what appears.
vi.setConfig({ testTimeout: 60000 });

let server;
let apiClient;
const answerWith = (path, body) => server.answerWith(path, body);

const spinnerActive = () => Boolean(document.querySelector('.docspinner.mdlSpinnerActive'));
const messages = () => Array.from(document.querySelectorAll('.dialog .formDialogContent .text'), el => el.textContent).join('\n');
const banners = () => Array.from(document.querySelectorAll('.viewLoadError'), el => el.textContent).join('\n');
const turn = () => new Promise(resolve => setTimeout(resolve));
const wait = (check, timeout = 10000) => vi.waitFor(check, { timeout });
// A screen that first fetches its own code: slow the first time on a busy host.
const LAZY = 45000;

/** A page or settings host holding a real template. */
async function mount(html = '') {
    const element = document.createElement('div');
    element.id = 'stage';
    element.innerHTML = html;
    document.body.append(element);
    await turn();
    return element;
}

async function page(html, Controller, params = {}) {
    const stage = await mount(html);
    const view = stage.firstElementChild;
    const controller = new Controller(view, params);
    return { view, controller };
}

const fire = (target, type, detail = {}) => target.dispatchEvent(new CustomEvent(type, { bubbles: true, cancelable: true, detail }));
const find = async selector => {
    await wait(() => expect(document.querySelector(selector)).not.toBeNull());
    return document.querySelector(selector);
};

async function chooseFile(inputSelector, file) {
    const input = await find(inputSelector);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fire(input, 'change');
    await turn();
}

const USER = { Id: 'user-1', ServerId: SERVER_ID, Configuration: {}, Policy: { IsAdministrator: true } };

function settings(Factory) {
    return async () => {
        const element = await mount();
        const userSettings = new UserSettings();
        return new Factory({ element, serverId: SERVER_ID, userId: 'user-1', userSettings, enableSaveButton: true });
    };
}

const SETTINGS = {
    display: settings(DisplaySettings),
    'home screen': settings(HomeScreenSettings),
    playback: settings(PlaybackSettings),
    subtitle: settings(SubtitleSettings)
};

const ITEM = { Id: 'item-1', ServerId: SERVER_ID, Type: 'Movie', Name: 'A title', MediaSources: [], MediaStreams: [], BackdropImageTags: [], ImageTags: {}, ProviderIds: {} };
const ignore = () => undefined;

function recordingFields(program) {
    return async () => {
        answerWith(/\/LiveTv\/Programs\/program-1$/, program);
        const parent = await mount();
        new RecordingFields({ parent, programId: 'program-1', serverId: SERVER_ID });
        await wait(() => expect(parent.querySelector('.recordingFields:not(.hide), .singleRecordingButton')).not.toBeNull());
        await new Promise(resolve => setTimeout(resolve, 200));
        return parent;
    };
}

/** What the person does: press a button of the dialog or menu on screen. */
const press = async selector => (await find(selector)).click();

/** Picks a button in a dialog and ends the closing animation jsdom never plays. */
async function answer(selector) {
    const button = await find(selector);
    const dialog = button.closest('.dialog');
    button.click();
    await turn();
    dialog.dispatchEvent(new Event(dom.whichAnimationEvent()));
}
const confirmIt = () => answer('.dialog [data-id="ok"]');
const choose = id => answer('.actionSheet [data-id="' + id + '"]');

/** Screens that could not load: the reason is on the screen, with Retry. */
const LOADS = [
    ['setup wizard: metadata language', async () => fire((await page(wizardSettingsHtml, WizardSettings)).view, 'viewshow')],
    ['setup wizard: first user', async () => fire((await page(wizardUserHtml, WizardUser)).view, 'viewshow')],
    ['dashboard: networking', async () => fire((await page(networkingHtml, Networking)).view, 'viewshow')],
    ['item details', async () => fire((await page(itemDetailsHtml, ItemDetails, { id: 'item-1', serverId: SERVER_ID })).view, 'viewshow')],
    ['add to collection', async () => {
        new CollectionEditor().show({ items: ['item-1'], serverId: SERVER_ID }).catch(ignore);
    }],
    ['channel mapping', async () => {
        new ChannelMapper({ serverId: SERVER_ID, providerId: 'guide' }).show();
    }],
    ['tuner discovery', async () => {
        new TunerPicker().show().catch(ignore);
    }],
    ['image search', async () => {
        imageDownloader.show('item-1', SERVER_ID, 'Movie').catch(ignore);
    }],
    ['image editor after it opened', async () => {
        answerWith(/\/Items\/item-1$/, ITEM);
        imageEditor.show({ itemId: 'item-1', serverId: SERVER_ID }).catch(ignore);
    }],
    ['metadata editor', async () => {
        metadataEditor.show('item-1', SERVER_ID);
    }],
    ['record dialog', async () => {
        recordingCreator.show('program-1', SERVER_ID).catch(ignore);
    }],
    ['recording editor', async () => {
        recordingEditor.show('timer-1', SERVER_ID);
    }],
    ['series recording editor', async () => {
        seriesRecordingEditor.show('series-timer-1', SERVER_ID).catch(ignore);
    }],
    ['Schedules Direct guide setup', async () => {
        await new SchedulesDirect(await mount(schedulesDirectHtml), 'guide', {}).init();
    }],
    ['XMLTV guide setup', async () => {
        await new XmlTv(await mount(xmlTvHtml), 'guide', {}).init();
    }],
    ['display settings', SETTINGS.display],
    ['home screen settings', SETTINGS['home screen']],
    ['playback settings', SETTINGS.playback],
    ['subtitle settings', SETTINGS.subtitle]
];

/** Dialogs that could not open, and saves and actions that failed: a message says why. */
const ACTIONS = [
    ['setup wizard: remote access save', async () => {
        const { view } = await page(wizardRemoteHtml, WizardRemote);
        fire(view.querySelector('form'), 'submit');
    }],
    ['setup wizard: metadata language save', async () => {
        const { view } = await page(wizardSettingsHtml, WizardSettings);
        answerWith(/\/Startup\/Configuration$/, {});
        fire(view.querySelector('form'), 'submit');
    }],
    ['setup wizard: user save', async () => {
        const { view } = await page(wizardUserHtml, WizardUser);
        fire(view.querySelector('form'), 'submit');
    }],
    ['dashboard: networking save', async () => {
        const { view } = await page(networkingHtml, Networking);
        view.querySelector('#txtPublicHttpPort').value = '80';
        view.querySelector('#txtPortNumber').value = '8096';
        view.querySelector('#chkEnableIP4').checked = true;
        fire(view.querySelector('form'), 'submit');
    }],
    ['cast device list', async () => showPlayerMenu(await mount())],
    ['split versions', async () => {
        const { view } = await page(itemDetailsHtml, ItemDetails, { id: 'item-1', serverId: SERVER_ID });
        view.querySelector('.btnSplitVersions').click();
        await confirmIt();
    }],
    ['merge versions', async () => {
        answerWith(/\/Users\/user-1$/, USER);
        answerWith(/\/Items\/(one|two)$/, ITEM);
        const card = id => '<div class="card" data-id="' + id + '" data-serverid="' + SERVER_ID + '" data-type="Movie" data-mediatype="Video"><div class="cardBox"></div></div>';
        const stage = await mount(card('one') + card('two'));
        startMultiSelect(stage.querySelector('.card'));
        await press('.card[data-id="two"] .chkItemSelect');
        await press('.btnSelectionPanelOptions');
        await choose('groupvideos');
    }],
    ['directory browser', async () => {
        new DirectoryBrowser().show({ path: '/media' });
    }],
    ['create collection', async () => {
        await collectionDialog([]);
        document.querySelector('#txtNewCollectionName').value = 'Mine';
        fire(document.querySelector('.newCollectionForm'), 'submit');
    }],
    ['add to an existing collection', async () => {
        await collectionDialog([{ Id: 'box-1', Name: 'Box' }]);
        document.querySelector('#selectCollectionToAddTo').value = 'box-1';
        fire(document.querySelector('.newCollectionForm'), 'submit');
    }],
    ['map a channel', async () => {
        answerWith(/\/LiveTv\/ChannelMappingOptions$/, { ProviderName: 'Guide', ProviderChannels: [{ Id: 'a', Name: 'A' }], TunerChannels: [{ Id: 't', Name: 'T', ProviderChannelId: 'a' }] });
        new ChannelMapper({ serverId: SERVER_ID, providerId: 'guide' }).show();
        await press('.btnMap');
        await choose('a');
    }],
    ['download an image', async () => {
        answerWith(/\/RemoteImages$/, { Images: [{ Url: 'https://images.test.invalid/a.jpg', ProviderName: 'P', Type: 'Primary' }], Providers: ['P'], TotalRecordCount: 1 });
        imageDownloader.show('item-1', SERVER_ID, 'Movie').catch(ignore);
        (await find('.btnDownloadRemoteImage, .btnImageCard')).click();
    }],
    ['upload an image', async () => {
        imageUploader.show({ itemId: 'item-1', serverId: SERVER_ID });
        await chooseFile('#uploadImage', new File(['x'], 'a.png', { type: 'image/png' }));
        fire(document.querySelector('.dialog form'), 'submit');
    }],
    ['image editor', async () => {
        imageEditor.show({ itemId: 'item-1', serverId: SERVER_ID }).catch(ignore);
    }],
    ['media info', async () => {
        await itemMediaInfo.show('item-1', SERVER_ID).catch(ignore);
    }],
    ['identify', async () => {
        itemIdentifier.show('item-1', SERVER_ID).catch(ignore);
    }],
    ['identify search', async () => {
        answerWith(/\/Items\/item-1$/, ITEM);
        answerWith(/\/ExternalIdInfos$/, []);
        itemIdentifier.show('item-1', SERVER_ID).catch(ignore);
        (await find('#txtLookupName')).value = 'A title';
        await turn();
        fire(document.querySelector('.popupIdentifyForm'), 'submit');
    }],
    ['lyrics editor', async () => {
        lyricsEditor.show('item-1', SERVER_ID).catch(ignore);
    }],
    ['lyrics search', async () => {
        answerWith(/\/Items\/item-1$/, ITEM);
        answerWith(/\/Localization\/cultures$/i, []);
        lyricsEditor.show('item-1', SERVER_ID).catch(ignore);
        const form = await find('.lyricsSearchForm');
        await turn();
        fire(form, 'submit');
    }],
    ['upload lyrics', async () => {
        lyricsUploader.show({ itemId: 'item-1', serverId: SERVER_ID });
        await chooseFile('#uploadLyrics', new File(['x'], 'a.lrc'));
        fire(document.querySelector('.uploadLyricsForm'), 'submit');
    }],
    ['subtitle editor', async () => {
        subtitleEditor.show('item-1', SERVER_ID).catch(ignore);
    }],
    ['subtitle search', async () => {
        answerWith(/\/Items\/item-1$/, ITEM);
        answerWith(/\/Localization\/cultures$/i, [{ DisplayName: 'English', ThreeLetterISOLanguageName: 'eng', TwoLetterISOLanguageName: 'en' }]);
        subtitleEditor.show('item-1', SERVER_ID).catch(ignore);
        const form = await find('.subtitleSearchForm');
        await turn();
        fire(form, 'submit');
    }],
    ['upload a subtitle', async () => {
        answerWith(/\/Localization\/cultures$/i, []);
        subtitleUploader.show({ itemId: 'item-1', serverId: SERVER_ID });
        await chooseFile('#uploadSubtitle', new File(['x'], 'a.srt'));
        fire(document.querySelector('.uploadSubtitleForm'), 'submit');
    }],
    ['schedule a recording', recordingButton({ program: {}, button: '.singleRecordingButton' })],
    ['cancel a recording', recordingButton({ program: { TimerId: 'timer-1', Status: 'New' }, button: '.singleRecordingButton', active: true })],
    ['record a series', recordingButton({ program: { IsSeries: true }, button: '.seriesRecordingButton' })],
    ['cancel a series recording', recordingButton({ program: { IsSeries: true, SeriesTimerId: 'series-timer-1' }, button: '.seriesRecordingButton', active: true })],
    ['stop a recording from a menu', async () => {
        recordingHelper.cancelTimerWithConfirmation('timer-1', SERVER_ID).catch(ignore);
        await confirmIt();
    }],
    ['stop a series from a menu', async () => {
        recordingHelper.cancelSeriesTimerWithConfirmation('series-timer-1', SERVER_ID).catch(ignore);
        await confirmIt();
    }],
    ['record from a card', async () => {
        await recordingHelper.toggleRecording(SERVER_ID, 'program-1').catch(ignore);
    }],
    ['a one-off programme cannot become a series, so its timer is cancelled', async () => {
        answerWith(/\/Items\/program-1$/, { IsSeries: false });
        await recordingHelper.changeRecordingToSeries(apiClient, 'timer-1', 'program-1').catch(ignore);
    }],
    ['cancel prompt: cancel this recording', cancelPrompt('canceltimer')],
    ['cancel prompt: cancel the series', cancelPrompt('cancelseriestimer')],
    ['delete a subtitle', async () => {
        const subtitle = { Type: 'Subtitle', Index: 2, Path: '/media/a.srt', IsExternal: true, Codec: 'srt', DisplayTitle: 'English' };
        answerWith(/\/Items\/item-1$/, { ...ITEM, MediaStreams: [subtitle], MediaSources: [{ Id: 'item-1', MediaStreams: [subtitle] }] });
        answerWith(/\/Localization\/cultures$/i, []);
        subtitleEditor.show('item-1', SERVER_ID).catch(ignore);
        await press('.subtitleEditorDialog button.btnDelete');
        await confirmIt();
    }],
    ['Schedules Direct lineup save', guideSave(SchedulesDirect, schedulesDirectHtml, '.formListings')],
    ['XMLTV guide save', guideSave(XmlTv, xmlTvHtml, '.xmltvForm')],
    ['watch-together menu', async () => {
        const { default: groupSelectionMenu } = await loadDynamicModule(() => import('plugins/syncPlay/ui/groupSelectionMenu'), 'groupSelectionMenu');
        groupSelectionMenu.show(await mount());
    }],
    ['save display settings', saveSettings('display')],
    ['save home screen settings', saveSettings('home screen')],
    ['save playback settings', saveSettings('playback')],
    ['save subtitle settings', saveSettings('subtitle')],
    ['save display settings, the user cannot be read', saveSettings('display', { userUnreadable: true })],
    ['save home screen settings, the user cannot be read', saveSettings('home screen', { userUnreadable: true })],
    ['save playback settings, the user cannot be read', saveSettings('playback', { userUnreadable: true })],
    ['save subtitle settings, the user cannot be read', saveSettings('subtitle', { userUnreadable: true })],
    ['folder picker: refresh', folderPickerReread(content => content.querySelector('.btnRefreshDirectories').click())],
    ['folder picker: typed path', folderPickerReread(content => {
        const input = content.querySelector('#txtDirectoryPickerPath');
        input.value = '/elsewhere';
        fire(input, 'change');
    })]
];

function cancelPrompt(choice) {
    return async () => {
        recordingHelper.toggleRecording(SERVER_ID, 'program-1', 'timer-1', 'New', 'series-timer-1').catch(ignore);
        await answer('.dialog [data-id="' + choice + '"]');
    };
}

/** A guide provider page that loaded, then cannot re-read the settings it is about to save. */
function guideSave(Provider, html, form) {
    return async () => {
        answerWith(/\/System\/Configuration\/livetv$/, { ListingProviders: [{ Id: 'guide' }], TunerHosts: [] });
        answerWith(/\/SchedulesDirect\/Countries$/, {});
        const stage = await mount(html);
        await new Provider(stage, 'guide', {}).init();
        const select = stage.querySelector('#selectListing');
        select?.add(new Option('Lineup', 'lineup-1', true, true));
        server.refuseWith(/\/System\/Configuration\/livetv$/, 503);
        fire(stage.querySelector(form), 'submit');
    };
}

function recordingButton({ program, button, active }) {
    return async () => {
        const parent = await recordingFields(program)();
        parent.querySelector(button + ' .material-icons').classList.toggle('recordingIcon-active', Boolean(active));
        parent.querySelector(button).click();
    };
}

/** The add-to-collection dialog, once it has listed the collections there are. */
async function collectionDialog(collections) {
    answerWith(/\/Items$/, { Items: collections });
    new CollectionEditor().show({ items: ['item-1'], serverId: SERVER_ID }).catch(ignore);
    const select = await find('#selectCollectionToAddTo');
    // The list's arrival releases the spinner, so a submit before it proves nothing.
    await wait(() => {
        expect(select.options).toHaveLength(collections.length + 1);
        expect(spinnerActive()).toBe(false);
    });
}

/**
 * A settings page that loaded, then a save that fails: every write is refused,
 * and with `userUnreadable` so is the read of the user that comes before them.
 */
function saveSettings(name, { userUnreadable = false } = {}) {
    return async () => {
        answerWith(/\/Users\/user-1$/, USER);
        answerWith(/\/DisplayPreferences\//, { CustomPrefs: {} });
        answerWith(/\/System\/Info$/, { CastReceiverApplications: [] });
        answerWith(/\/System\/Endpoint$/, { IsInNetwork: true });
        answerWith(/\/Localization\/cultures$/i, []);
        answerWith(/\/(UserViews|Views)$/, { Items: [] });
        answerWith(/\/GroupingOptions$/, []);
        const instance = await SETTINGS[name]();
        await wait(() => expect(spinnerActive()).toBe(false));
        // The page really loaded, so what fails next is the save.
        expect(banners()).toBe('');
        if (userUnreadable) {
            server.refuseWith(/\/Users\/user-1$/, 503);
        }
        instance.submit();
    };
}

/** A folder picker that listed its folder, then cannot list one again. */
function folderPickerReread(reread) {
    return async () => {
        answerWith(/\/Environment\/DirectoryContents$/, []);
        answerWith(/\/Environment\/ParentPath$/, '/');
        new DirectoryBrowser().show({ path: '/media' });
        const input = await find('#txtDirectoryPickerPath');
        await wait(() => {
            expect(input.value).toBe('/media');
            expect(spinnerActive()).toBe(false);
        });
        server.refuseWith(/\/Environment\/DirectoryContents$/, 503);
        reread(input.closest('.dialog'));
    };
}

beforeAll(async () => {
    // What the app sets up before any screen: a router history and a string table.
    appRouter.initialize(createMemoryHistory());
    globalize.register({ name: 'core', strings: [] });
    globalize.defaultModule('core');
    server = await startRefusingServer();
    await pluginManager.loadPlugin(loadDynamicModule(() => import('plugins/sessionPlayer/plugin'), 'plugins/sessionPlayer/plugin'));
});

afterAll(() => server.close());

beforeEach(() => {
    apiClient = server.connect();
    window.scrollTo = () => undefined;
});

afterEach(() => {
    document.querySelectorAll('#stage, .dialogContainer, .dialogBackdrop, .selectionCommandsPanel').forEach(el => {
        el.remove();
    });
    loading.hide();
});

describe('a screen whose request fails', () => {
    it.each(LOADS)('%s releases the spinner and says why', async (_name, load) => {
        await load();

        await wait(() => {
            expect(banners()).toContain(REASON);
            expect(spinnerActive()).toBe(false);
        });
    });
});

describe('a lazily opened screen whose request fails', () => {
    it('metadata page releases the spinner and says why', async () => {
        const { view } = await page(editItemMetadataHtml, EditItemMetadata);
        setCurrentItemId('item-1');
        fire(view, 'viewshow');

        await wait(() => {
            expect(banners()).toContain(REASON);
            expect(spinnerActive()).toBe(false);
        });
    });

    it('guide provider page releases the spinner and says why', async () => {
        window.history.replaceState({}, '', '?type=xmltv&id=guide');
        const stage = await mount(guideProviderHtml);
        fire(stage.querySelector('#liveTvGuideProviderPage'), 'pageshow');

        await wait(() => {
            expect(banners()).toContain(REASON);
            expect(spinnerActive()).toBe(false);
        }, LAZY);
    });

    it('removing a saved server that fails releases the spinner and says why', async () => {
        const { view } = await page(selectServerHtml, SelectServer);
        fire(view, 'viewshow', { isRestored: false });
        const card = await find('.servers .card[data-id="' + SERVER_ID + '"]');
        card.click();
        await choose('delete');
        // Gone from this browser's list in the meantime, so removing it fails.
        const credentials = ServerConnections.credentialProvider().credentials();
        credentials.Servers = [];
        ServerConnections.credentialProvider().credentials(credentials);
        await confirmIt();

        await wait(() => {
            expect(messages()).toContain('MessageActionFailed');
            expect(spinnerActive()).toBe(false);
        });
    });

    it('opening a book the server will not send releases the spinner and says why', async () => {
        new BookPlayer().play({ items: [{ ...ITEM, Type: 'Book' }] }).catch(ignore);

        await wait(() => {
            expect(messages()).toContain('503');
            expect(spinnerActive()).toBe(false);
        }, LAZY);
    });
});

describe('an action whose request fails', () => {
    it.each(ACTIONS)('%s releases the spinner and says why', async (_name, act) => {
        await act();

        await wait(() => expect({ said: messages(), spinner: spinnerActive() })
            .toEqual({ said: expect.stringContaining(REASON), spinner: false }));
    });
});

describe('a save that loses the connection', () => {
    it('setup wizard: the user save releases the spinner and says it failed', async () => {
        server.hangUpOn(/\/Startup\/User$/);
        const { view } = await page(wizardUserHtml, WizardUser);

        fire(view.querySelector('form'), 'submit');

        await wait(() => expect({ said: messages(), spinner: spinnerActive() })
            .toEqual({ said: expect.stringContaining('MessageActionFailed'), spinner: false }));
    });
});

describe('a choice that needs the server first', () => {
    it('a folder the server says is missing is not chosen', async () => {
        server.refuseWith(/\/Environment\/ValidatePath$/, 404);
        const chosen = [];
        new DirectoryBrowser().show({ path: '/media', callback: path => chosen.push(path) });
        const form = (await find('#txtDirectoryPickerPath')).closest('form');

        fire(form, 'submit');

        await wait(() => expect(messages()).toContain('PathNotFound'));
        expect(chosen).toEqual([]);
    });

    it('the recording editor stays open while asked to confirm, and when the recording is kept', async () => {
        answerWith(/\/LiveTv\/Timers\/timer-1$/, { Id: 'timer-1', PrePaddingSeconds: 0, PostPaddingSeconds: 0 });
        let outcome;
        recordingEditor.show('timer-1', SERVER_ID).then(result => {
            outcome = result;
        });
        await wait(() => expect(spinnerActive()).toBe(false));

        const dismissed = [];
        const note = event => dismissed.push(event.target.classList.contains('recordingDialog') ? 'editor' : 'question');
        document.addEventListener('closing', note, true);

        await press('.recordingDialog .btnCancelRecording');
        await find('.dialog [data-id="ok"]');
        await new Promise(resolve => setTimeout(resolve, 500));
        expect(dismissed).toEqual([]);
        await answer('.dialog [data-id="cancel"]');
        await new Promise(resolve => setTimeout(resolve, 500));

        document.removeEventListener('closing', note, true);
        expect(dismissed).toEqual(['question']);
        expect(outcome).toBeUndefined();
    });

    it('the record command on a recording in a series offers to cancel the series', async () => {
        const stage = await mount('<div><button class="itemAction" data-action="record" data-id="program-1" data-type="Program"'
            + ` data-serverid="${SERVER_ID}" data-timerid="timer-1" data-seriestimerid="series-timer-1">Record</button></div>`);
        shortcuts.on(stage);

        stage.querySelector('.itemAction').click();

        await find('.dialog [data-id="cancelseriestimer"]');
        shortcuts.off(stage);
    });
});
