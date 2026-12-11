/**
 * A link to a rule, e.g. from the tab "Usage" of an object in admin: `#tab-text2command-<instance>/<rule id>` in the
 * address of admin (the tab runs in its iframe), or `#<rule id>` in the address of the tab itself.
 */

/** The window whose address holds the link: admin around the tab, or the tab itself */
function linkWindow(): Window {
    try {
        // the parent is admin of the same origin; reading its address throws if it is not
        if (window.parent && window.parent !== window && window.parent.location.hash !== undefined) {
            return window.parent;
        }
    } catch {
        // another origin
    }
    return window;
}

/**
 * The parts of the address after `#`, decoded
 *
 * @param win the window with the address
 */
function hashParts(win: Window): string[] {
    return win.location.hash
        .replace(/^#/, '')
        .split('/')
        .map(part => {
            try {
                return decodeURIComponent(part);
            } catch {
                return part;
            }
        });
}

/**
 * Reads the ID of the linked rule from the address, null if there is none
 *
 * @param instance the instance of the tab
 */
export function readRuleLink(instance: number): string | null {
    const win = linkWindow();
    const parts = hashParts(win);
    // the tab of admin is `tab-text2command-<instance>` (`common.adminTab.singleton` is not set)
    const ownTab = parts[0] === `tab-text2command-${instance}` || parts[0] === 'tab-text2command';
    const id = win === window ? parts[0] : ownTab ? parts[1] : '';
    return id || null;
}

/** Removes the link from the address, so a reload does not open the rule again */
export function clearRuleLink(): void {
    const win = linkWindow();
    try {
        const hash = win === window ? '' : `#${hashParts(win)[0]}`;
        // replaceState fires no "hashchange": admin stays where it is
        win.history.replaceState(win.history.state, '', `${win.location.pathname}${win.location.search}${hash}`);
    } catch {
        // not allowed: the link stays
    }
}

/**
 * Calls the handler when the address gets a new link (admin keeps its tab, the user follows another link)
 *
 * @param instance the instance of the tab
 * @param handler called with the ID of the linked rule
 * @returns the function that stops listening
 */
export function onRuleLink(instance: number, handler: (ruleId: string) => void): () => void {
    const win = linkWindow();
    const listener = (): void => {
        const ruleId = readRuleLink(instance);
        if (ruleId) {
            handler(ruleId);
        }
    };
    win.addEventListener('hashchange', listener);
    return () => win.removeEventListener('hashchange', listener);
}
