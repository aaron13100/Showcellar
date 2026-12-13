// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
// The webpack build exposes jQuery as a global (expose-loader) and the older
// editor screens read it as soon as they are imported, so a test imports this first.
import jQuery from 'jquery';

window.$ = window.jQuery = jQuery;
