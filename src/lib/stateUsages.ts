/**
 * Where the rules use states - the answer to the message `getStateUsages`, which admin sends to every instance with
 * `common.supportedMessages.stateUsages`. admin shows it in the object browser (tab "Usage", markers in the tree) and
 * warns with it before an object is deleted.
 *
 * The rules live in `native.rules` of the instance object. Which state a rule reads or writes depends on its template:
 * see {@link TEMPLATES}, which follows the handlers in `simpleControl.ts`.
 */
import { commands } from './langModel';
import { extractBinding } from './simpleControl';
import type { RuleAck, RuleArgument, Text2CommandRule } from './types';

// The contract of js-controller (`StateUsagesRequest`, `StateUsagesAnswer`, `StateUsage` in objects.d.ts). The
// published @iobroker/types may not have it yet, so it is repeated here.

/** read: the value is read or shown, write: it is written or controlled, trigger: its change starts something */
export type StateUsageAccess = 'read' | 'write' | 'trigger';

/** The request of admin */
export interface StateUsagesRequest {
    /** Only the usages of these IDs, including the patterns that match one of them. Without it: all usages */
    ids?: string[];
    /** Language of the texts in `StateUsage.where` */
    lang?: ioBroker.Languages;
}

/** The answer to `getStateUsages` */
export interface StateUsagesAnswer {
    version: 1;
    usages: StateUsage[];
    error?: string;
}

/** One usage of a state: one entry per ID and place */
export interface StateUsage {
    /** ID of the state or object, or a pattern if `pattern` is set */
    id: string;
    /** `*` wildcard (like subscribeForeignStates) or a regular expression as `/.../flags` */
    pattern?: boolean;
    access?: StateUsageAccess[];
    /** The place, coarse to fine, in the requested language, e.g. `['Rule "Light"', 'Device or variable ID']` */
    where: string[];
    /** The object that holds the usage: the instance object, the rules are in its `native` */
    objectId?: string;
    /** Starting with `#`: a route inside admin; otherwise a URL */
    link?: string;
    /** false if the usage is not active now (the rule has no keywords and never matches) */
    active?: boolean;
    /** Only seen at runtime */
    runtime?: boolean;
}

/** What the handler of a template does with the states of a rule */
interface TemplateUsage {
    /** The arguments that are state IDs, by index in `args`, and what the handler does with the state */
    ids?: Record<number, StateUsageAccess[]>;
    /** The indexes of the arguments that are texts with bindings `{id}`, whose states are read */
    bindings?: number[];
    /** The answer (`ack`) is a text with bindings `{id}`, whose states are read */
    ackBindings?: boolean;
}

/**
 * What every template does, like its handler in `main.ts` (`commandsCallbacks`):
 * - `outsideTemperature`, `insideTemperature` (sayTemperature): read the state and fill the bindings of the answer
 * - `userDeviceControl`: writes the value into the state (only its object is read) and fills the bindings of the answer
 * - `userQuery`: reads the state and the optional second (and third) one and fills the bindings of the answer
 * - `sendText`: writes the text into the state; the value to write is a text with bindings, the answer is not
 * - `buildAnswer`: only fills the bindings of the answer
 * - `functionOnOff`, `blindsUpDown`: control the states that the rooms and functions of the text name, no state IDs
 * - `whatTimeIsIt`, `whatIsYourName`, `goodBoy`, `thankYou`: no states, the answer is said as it is
 */
const TEMPLATES: Record<string, TemplateUsage> = {
    whatTimeIsIt: {},
    whatIsYourName: {},
    outsideTemperature: { ids: { 0: ['read'] }, ackBindings: true },
    insideTemperature: { ids: { 0: ['read'] }, ackBindings: true },
    functionOnOff: {},
    blindsUpDown: {},
    sendText: { ids: { 0: ['write'] }, bindings: [1] },
    userDeviceControl: { ids: { 0: ['write'] }, ackBindings: true },
    // the GUI offers 3 arguments, the handler reads a 4th one too
    userQuery: { ids: { 0: ['read'], 2: ['read'], 3: ['read'] }, ackBindings: true },
    buildAnswer: { ackBindings: true },
    goodBoy: {},
    thankYou: {},
};

/** The templates whose handler is known (for the tests: every template of `commands` must be listed) */
export const KNOWN_TEMPLATES: string[] = Object.keys(TEMPLATES);

/**
 * What the handler of a template does with the states; null if the template has no handler and uses no states
 *
 * @param name the name of the template, e.g. `userQuery`
 */
function getTemplateUsage(name: string): TemplateUsage | null {
    if (Object.hasOwn(TEMPLATES, name)) {
        return TEMPLATES[name];
    }
    if (!Object.hasOwn(commands, name)) {
        return null;
    }
    // a new template that is not analyzed here: its IDs may be read and written
    const ids: Record<number, StateUsageAccess[]> = {};
    commands[name].args?.forEach((arg, i) => {
        if (arg.type === 'id') {
            ids[i] = ['read', 'write'];
        }
    });
    return { ids, ackBindings: true };
}

const ACCESS_ORDER: StateUsageAccess[] = ['read', 'write', 'trigger'];

const WORDS: Record<string, ioBroker.Translated> = {
    'Rule "%s"': {
        en: 'Rule "%s"',
        de: 'Regel "%s"',
        ru: 'Правило "%s"',
        pt: 'Regra "%s"',
        nl: 'Regel "%s"',
        fr: 'Règle "%s"',
        it: 'Regola "%s"',
        es: 'Regla "%s"',
        pl: 'Reguła "%s"',
        uk: 'Правило "%s"',
        'zh-cn': '规则 "%s"',
    },
    'Confirmation text': {
        en: 'Confirmation text',
        de: 'Bestätigungstext',
        ru: 'Текст подтверждения',
        pt: 'Texto de confirmação',
        nl: 'Bevestigingstekst',
        fr: 'Texte de confirmation',
        it: 'Testo di conferma',
        es: 'Texto de confirmación',
        pl: 'Tekst potwierdzający',
        uk: 'Текст підтвердження',
        'zh-cn': '确认文字',
    },
    'Argument %s': {
        en: 'Argument %s',
        de: 'Argument %s',
        ru: 'Аргумент %s',
        pt: 'Argumento %s',
        nl: 'Argument %s',
        fr: 'Argument %s',
        it: 'Argomento %s',
        es: 'Argumento %s',
        pl: 'Argument %s',
        uk: 'Аргумент %s',
        'zh-cn': '参数 %s',
    },
    Settings: {
        en: 'Settings',
        de: 'Einstellungen',
        ru: 'Настройки',
        pt: 'Configurações',
        nl: 'Instellingen',
        fr: 'Paramètres',
        it: 'Impostazioni',
        es: 'Configuración',
        pl: 'Ustawienia',
        uk: 'Налаштування',
        'zh-cn': '设置',
    },
    'Answer in ID': {
        en: 'Answer in ID',
        de: 'Antwort in ID',
        ru: 'Ответ в ID',
        pt: 'Resposta em ID',
        nl: 'Antwoord in ID',
        fr: "Réponse dans l'ID",
        it: 'Risposta in ID',
        es: 'Respuesta en ID',
        pl: 'Odpowiedź w ID',
        uk: 'Відповідь в ID',
        'zh-cn': '答案写入 ID',
    },
    "Processor's ID": {
        en: "Processor's ID",
        de: 'Prozessor-ID',
        ru: 'ID обработчика',
        pt: 'ID do processador',
        nl: 'Verwerker-ID',
        fr: 'ID du processeur',
        it: 'ID del processore',
        es: 'ID del procesador',
        pl: 'ID procesora',
        uk: 'ID процесора',
        'zh-cn': '处理器 ID',
    },
};

/**
 * Translates one of the fixed words; English if the language is unknown
 *
 * @param word the key in WORDS
 * @param lang the language
 * @param arg replaces `%s`
 */
function translate(word: keyof typeof WORDS, lang: ioBroker.Languages | undefined, arg?: string): string {
    const text = WORDS[word][lang || 'en'] || WORDS[word].en;
    return arg === undefined ? text : text.replace('%s', arg);
}

/**
 * A text of the language model in the language, English if it is missing
 *
 * @param texts the translations
 * @param lang the language
 */
function getText(texts: Record<string, string> | undefined, lang: ioBroker.Languages | undefined): string {
    return (texts && (texts[lang || 'en'] || texts.en)) || '';
}

/**
 * The name of a rule as the tab shows it: its own name, or the name of its template
 *
 * @param rule the rule
 * @param lang the language
 */
function getRuleName(rule: Text2CommandRule, lang: ioBroker.Languages | undefined): string {
    if (typeof rule.name === 'string' && rule.name.trim()) {
        return rule.name.trim();
    }
    return getText(commands[rule.template]?.name, lang) || String(rule.template);
}

/**
 * The state ID in an argument of a rule; empty if it holds none
 *
 * @param value the argument
 */
function getId(value: RuleArgument | RuleAck): string {
    return typeof value === 'string' ? value.trim() : '';
}

/**
 * The states that the bindings `{id}` of a text read, like `parseTemplates()`: also the further variables of a
 * formula `{a:id1;b:id2;a+b}`
 *
 * @param text the text with bindings
 */
export function getBindingIds(text: unknown): string[] {
    const ids = new Set<string>();
    for (const binding of extractBinding(text) || []) {
        const found = [binding.systemOid];
        const evalOperation = binding.operations?.find(operation => operation.op === 'eval');
        if (Array.isArray(evalOperation?.arg)) {
            for (const variable of evalOperation.arg) {
                if (typeof variable === 'object' && variable) {
                    found.push(variable.systemOid);
                }
            }
        }
        for (const id of found) {
            // `{t: hm-rpc.0.x.TEMPERATURE}` leaves the space after the colon; `.val` & co. name an attribute
            const clean = typeof id === 'string' ? id.trim().replace(/\.(val|ack|ts|lc)$/, '') : '';
            if (clean) {
                ids.add(clean);
            }
        }
    }
    return [...ids];
}

/** What `collectStateUsages` needs */
export interface CollectOptions {
    /** `native.rules` of the instance */
    rules: Text2CommandRule[] | undefined;
    /** `native.sayitInstance`: the state that gets every answer */
    sayitInstance?: string;
    /** `native.processorId`: the state of an external processor (e.g. a script) that gets the texts first */
    processorId?: string;
    /** The namespace of the instance, e.g. `text2command.0` */
    namespace: string;
    lang?: ioBroker.Languages;
}

/**
 * Lists every state the rules and the settings use, in the language of the request (one usage per ID and place):
 * - the state IDs in the arguments of a rule, read or written as its template does (see {@link TEMPLATES})
 * - the bindings `{id}` in the answer of a rule (or in the value to write of "Write text to state"): read
 * - the state of "Answer in ID" (`native.sayitInstance`): write
 * - the state of the external processor (`native.processorId`): the task is written into it, its answer with
 *   `ack = true` is subscribed and read (read, write, trigger)
 *
 * A rule without keywords never matches, so its usages are not active. Every link opens the tab of the instance,
 * that of a rule with the rule selected.
 *
 * @param options the configuration and the language
 */
export function collectStateUsages(options: CollectOptions): StateUsage[] {
    const { namespace, lang } = options;
    const objectId = `system.adapter.${namespace}`;
    // the tab of a non-singleton adapter is `tab-<adapter>-<instance>`
    const link = `#tab-${namespace.replace(/\.(\d+)$/, '-$1')}`;
    const result: StateUsage[] = [];
    const byPlace = new Map<string, StateUsage>();

    const add = (id: string, access: StateUsageAccess[], where: string[], usageLink: string, active: boolean): void => {
        // two rules may have the same name: the link tells them apart
        const key = JSON.stringify([id, usageLink, ...where]);
        const existing = byPlace.get(key);
        if (existing) {
            existing.access = ACCESS_ORDER.filter(item => existing.access?.includes(item) || access.includes(item));
            return;
        }
        const usage: StateUsage = { id, access: [...access], where, objectId, link: usageLink };
        if (!active) {
            usage.active = false;
        }
        byPlace.set(key, usage);
        result.push(usage);
    };

    const rules = Array.isArray(options.rules) ? options.rules : [];
    for (const rule of rules) {
        if (!rule || typeof rule !== 'object' || typeof rule.template !== 'string') {
            continue;
        }
        // a template without handler (e.g. an old one) uses no states
        const template = getTemplateUsage(rule.template);
        if (!template) {
            continue;
        }
        const definition = commands[rule.template];
        const ruleWhere = [translate('Rule "%s"', lang, getRuleName(rule, lang))];
        const ruleLink = typeof rule.id === 'string' && rule.id ? `${link}/${encodeURIComponent(rule.id)}` : link;
        // like findMatched(): a rule without keywords is skipped
        const active = !!rule.words;
        const args = Array.isArray(rule.args) ? rule.args : [];
        const argLabel = (i: number): string =>
            getText(definition?.args?.[i]?.name, lang) || translate('Argument %s', lang, String(i + 1));

        for (const [index, access] of Object.entries(template.ids || {})) {
            const i = Number(index);
            const id = getId(args[i]);
            if (id) {
                add(id, access, [...ruleWhere, argLabel(i)], ruleLink, active);
            }
        }
        for (const i of template.bindings || []) {
            for (const id of getBindingIds(args[i])) {
                add(id, ['read'], [...ruleWhere, argLabel(i)], ruleLink, active);
            }
        }
        if (template.ackBindings) {
            for (const id of getBindingIds(rule.ack)) {
                add(id, ['read'], [...ruleWhere, translate('Confirmation text', lang)], ruleLink, active);
            }
        }
    }

    const sayitInstance = getId(options.sayitInstance);
    if (sayitInstance) {
        add(sayitInstance, ['write'], [translate('Settings', lang), translate('Answer in ID', lang)], link, true);
    }
    const processorId = getId(options.processorId);
    if (processorId) {
        add(
            processorId,
            ['read', 'write', 'trigger'],
            [translate('Settings', lang), translate("Processor's ID", lang)],
            link,
            true,
        );
    }
    return result;
}

/**
 * Converts a pattern (`*` or `/regex/flags`) into a regular expression; null if it is broken.
 *
 * @param pattern the pattern
 */
export function patternToRegExp(pattern: string): RegExp | null {
    try {
        const m = pattern.match(/^\/(.+)\/([a-z]*)$/);
        if (m) {
            return new RegExp(m[1], m[2].replace(/[gy]/g, ''));
        }
        return new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    } catch {
        return null;
    }
}

/**
 * Keeps only the usages of the requested IDs, including the patterns that match one of them
 *
 * @param usages the usages
 * @param ids the requested IDs; empty or missing: all
 */
export function filterStateUsages(usages: StateUsage[], ids?: string[]): StateUsage[] {
    if (!ids?.length) {
        return usages;
    }
    const wanted = new Set(ids);
    const regExps = new Map<string, RegExp | null>();
    return usages.filter(usage => {
        if (!usage.pattern) {
            return wanted.has(usage.id);
        }
        let re = regExps.get(usage.id);
        if (re === undefined) {
            re = patternToRegExp(usage.id);
            regExps.set(usage.id, re);
        }
        return !!re && ids.some(id => re.test(id));
    });
}

/**
 * The answer to `getStateUsages` for the configuration of the instance
 *
 * @param message the request of admin: `{ids?, lang?}`
 * @param config `native` of the instance object
 * @param namespace the namespace of the instance, e.g. `text2command.0`
 */
export function getStateUsages(
    message: unknown,
    config: Partial<ioBroker.AdapterConfig> | undefined,
    namespace: string,
): StateUsagesAnswer {
    const request = (message && typeof message === 'object' ? message : {}) as { ids?: unknown; lang?: unknown };
    const lang = typeof request.lang === 'string' && request.lang ? (request.lang as ioBroker.Languages) : 'en';
    const ids = Array.isArray(request.ids)
        ? (request.ids as unknown[]).filter((id): id is string => typeof id === 'string' && !!id)
        : undefined;
    const usages = collectStateUsages({
        rules: config?.rules,
        sayitInstance: config?.sayitInstance,
        processorId: config?.processorId,
        namespace,
        lang,
    });
    return { version: 1, usages: filterStateUsages(usages, ids) };
}
