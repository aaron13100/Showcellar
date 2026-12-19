// SlopTank modification notice: added or changed by SlopTank on 2026-12-19.
import escapeHtml from 'escape-html';

import alert from 'components/alert';

import { setActionErrorPresenter } from './actionFailure';

// The reason is the server's own text, so it is escaped: the dialog parses markup.
setActionErrorPresenter(({ title, text }) => alert({ title, text: escapeHtml(text) }));
