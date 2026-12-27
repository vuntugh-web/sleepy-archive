import { eventSource, event_types, saveSettingsDebounced } from "../../../script.js";
import { extension_settings } from "../../../extensions.js";
import { getScriptsByType, saveScriptsByType, SCRIPT_TYPES } from "../../../extensions/regex/engine.js";

const MODULE = "sleepy_archive";
const CATALOG_URL = new URL("./catalog.json", import.meta.url);
const GLOBAL = SCRIPT_TYPES.GLOBAL;

let catalog = null;
let root = null;
let dialog = null;
let busy = false;
let initializing = false;
let observer = null;
let quickLauncher = null;

function notify(message, type = "info") {
    const fn = globalThis.toastr?.[type] ?? globalThis.toastr?.info;
    if (typeof fn === "function") fn(message, "sleepy archive");
}

async function loadCatalog() {
    const response = await fetch(CATALOG_URL);
    if (!response.ok) throw new Error(`Не удалось загрузить каталог: ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.packs) || !data.packs.length) throw new Error("Каталог оформлений пуст.");
    return data;
}

async function readPack(pack) {
    const response = await fetch(new URL(pack.file, import.meta.url));
    if (!response.ok) throw new Error(`Не удалось загрузить ${pack.file}: ${response.status}`);
    const scripts = await response.json();
    if (!Array.isArray(scripts)) throw new Error(`Файл ${pack.file} должен содержать массив Regex Scripts.`);
    const valid = scripts.filter(script =>
        script && typeof script.id === "string" &&
        typeof script.scriptName === "string" &&
        typeof script.findRegex === "string" &&
        typeof script.replaceString === "string"
    );
    if (valid.length !== scripts.length) throw new Error(`В ${pack.name} обнаружены некорректные Regex Scripts.`);
    pack.scriptIds = valid.map(script => script.id);
    return valid;
}

async function refreshChat() {
    try {
        const reload = globalThis.SillyTavern?.getContext?.()?.reloadCurrentChat;
        if (typeof reload === "function") await reload();
    } catch (error) {
        console.warn("[sleepy archive] Не удалось обновить чат автоматически.", error);
    }
}

function currentPack() {
    const activeId = extension_settings[MODULE]?.activeStyle;
    return catalog.packs.find(pack => pack.id === activeId) ?? catalog.packs[0];
}

async function activatePack(pack, { silent = false } = {}) {
    if (busy) return;
    busy = true;
    render();
    try {
        const scripts = await readPack(pack);
        const current = getScriptsByType(GLOBAL);
        const oldById = new Map(current.map(script => [script.id, script]));
        const replacements = scripts.map(script => ({
            ...script,
            disabled: oldById.has(script.id)
                ? Boolean(oldById.get(script.id).disabled)
                : Boolean(script.disabled),
        }));
        const ids = new Set(replacements.map(script => script.id));
        const kept = current.filter(script => !ids.has(script.id));
        await saveScriptsByType([...kept, ...replacements], GLOBAL);

        extension_settings[MODULE] ??= {};
        extension_settings[MODULE].activeStyle = pack.id;
        saveSettingsDebounced();

        await refreshChat();
        if (!silent) notify(`Оформление «${pack.name}» применено.`, "success");
    } catch (error) {
        console.error("[sleepy archive] Ошибка применения оформления:", error);
        notify("Не удалось применить оформление. Проверь консоль SillyTavern.", "error");
    } finally {
        busy = false;
        render();
    }
}

function closeMenu() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
}

function openMenu() {
    if (!dialog) return;
    render();
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.setAttribute("open", "");
    }
}

function createMenu() {
    root = document.createElement("section");
    root.id = "sleepy_archive_settings";
    root.className = "sleepy-archive";

    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "sleepy-archive__launcher";
    launcher.innerHTML = '<span class="sleepy-archive__launcher-icon" aria-hidden="true">☾</span><span><strong>sleepy archive</strong><small>выбор оформления чата</small></span><span class="sleepy-archive__launcher-arrow" aria-hidden="true">↗</span>';
    launcher.addEventListener("click", openMenu);
    root.append(launcher);

    dialog = document.createElement("dialog");
    dialog.className = "sleepy-archive__dialog";
    dialog.setAttribute("aria-label", "Выбор оформления sleepy archive");
    dialog.addEventListener("click", event => {
        if (event.target === dialog) closeMenu();
    });

    const shell = document.createElement("div");
    shell.className = "sleepy-archive__window";

    const header = document.createElement("header");
    header.className = "sleepy-archive__heading";
    header.innerHTML = `
      <div class="sleepy-archive__sigil" aria-hidden="true">☾</div>
      <div class="sleepy-archive__heading-copy">
        <div class="sleepy-archive__eyebrow">a little library of appearances</div>
        <div class="sleepy-archive__title">sleepy archive</div>
        <div class="sleepy-archive__subtitle">коллекция regex-оформлений</div>
      </div>`;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "sleepy-archive__close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Закрыть меню");
    close.addEventListener("click", closeMenu);
    header.append(close);

    const content = document.createElement("div");
    content.className = "sleepy-archive__content";
    shell.append(header, content);
    dialog.append(shell);
    root.append(dialog);
    render();
    return root;
}

function render() {
    if (!dialog || !catalog) return;
    const content = dialog.querySelector(".sleepy-archive__content");
    if (!content) return;
    content.replaceChildren();

    const intro = document.createElement("p");
    intro.className = "sleepy-archive__intro";
    intro.textContent = "Выбери оформление. При переключении заменяются только Regex Scripts этой коллекции; остальные твои Regex Scripts остаются нетронутыми.";
    content.append(intro);

    const choices = document.createElement("div");
    choices.className = "sleepy-archive__choices";
    const active = currentPack();

    for (const pack of catalog.packs) {
        const selected = pack.id === active.id;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sleepy-archive__choice" + (selected ? " is-active" : "");
        button.style.setProperty("--pack-accent", pack.accent || "#a88ade");
        button.setAttribute("aria-pressed", String(selected));
        button.disabled = busy || selected;

        const dot = document.createElement("span");
        dot.className = "sleepy-archive__choice-dot";
        const copy = document.createElement("span");
        copy.className = "sleepy-archive__choice-copy";
        const name = document.createElement("span");
        name.className = "sleepy-archive__choice-name";
        name.textContent = pack.name;
        const subtitle = document.createElement("span");
        subtitle.className = "sleepy-archive__choice-subtitle";
        subtitle.textContent = pack.subtitle || "";
        copy.append(name, subtitle);

        const mark = document.createElement("span");
        mark.className = "sleepy-archive__choice-mark";
        mark.textContent = selected ? "✓ выбрано" : "применить";
        button.append(dot, copy, mark);
        button.addEventListener("click", () => activatePack(pack));
        choices.append(button);
    }
    content.append(choices);

    const activeCard = document.createElement("section");
    activeCard.className = "sleepy-archive__active";
    const activeTitle = document.createElement("div");
    activeTitle.className = "sleepy-archive__active-title";
    activeTitle.textContent = `текущее оформление · ${active.name}`;
    const description = document.createElement("p");
    description.className = "sleepy-archive__description";
    description.textContent = active.description || "";
    activeCard.append(activeTitle, description);

    const current = getScriptsByType(GLOBAL);
    const ids = new Set(active.scriptIds || []);
    const scripts = current.filter(script => ids.has(script.id));

    const toolbar = document.createElement("div");
    toolbar.className = "sleepy-archive__toolbar";

    const counter = document.createElement("span");
    counter.className = "sleepy-archive__counter";
    const updateCounter = () => {
        counter.textContent = `${scripts.filter(script => !script.disabled).length} / ${scripts.length} элементов включено`;
    };
    updateCounter();

    const makeToggle = (label, enabled) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sleepy-archive__action";
        button.textContent = label;
        button.disabled = busy;
        button.addEventListener("click", async () => {
            scripts.forEach(script => { script.disabled = !enabled; });
            button.disabled = true;
            await saveScriptsByType(current, GLOBAL);
            render();
            await refreshChat();
        });
        return button;
    };
    toolbar.append(counter, makeToggle("включить все", true), makeToggle("выключить все", false));
    activeCard.append(toolbar);

    const list = document.createElement("div");
    list.className = "sleepy-archive__script-list";
    for (const script of scripts) {
        const label = document.createElement("label");
        label.className = "sleepy-archive__script";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = !script.disabled;
        checkbox.disabled = busy;
        checkbox.addEventListener("change", async () => {
            script.disabled = !checkbox.checked;
            await saveScriptsByType(current, GLOBAL);
            updateCounter();
            await refreshChat();
        });
        const name = document.createElement("span");
        name.className = "sleepy-archive__script-name";
        name.textContent = script.scriptName;
        label.append(checkbox, name);
        list.append(label);
    }
    activeCard.append(list);
    content.append(activeCard);

    const footer = document.createElement("div");
    footer.className = "sleepy-archive__footer";
    footer.textContent = "୨୧  выбор и настройки сохраняются автоматически  ୨୧";
    content.append(footer);
}

function mount() {
    if (!catalog) return false;

    const target = document.querySelector('#extensions_settings') || document.querySelector('#extensions_settings2');
    if (target && !root) target.append(createMenu());

    // Add a direct launcher to SillyTavern's real Extensions dropdown.
    const extensionsMenu = document.querySelector('#extensionsMenu');
    if (extensionsMenu && !quickLauncher) {
        quickLauncher = document.createElement('div');
        quickLauncher.className = 'sleepy-archive__quick-entry';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'menu_button';
        button.textContent = '☾  sleepy archive · regex-оформления';
        button.addEventListener('click', () => {
            openMenu();
            extensionsMenu.style.display = 'none';
        });
        quickLauncher.append(button);
        extensionsMenu.append(quickLauncher);
    }

    // Fallback: keep the dialog usable even if the settings panel is not mounted.
    if (!root && document.body && quickLauncher) document.body.append(createMenu());
    return Boolean(root?.isConnected && quickLauncher?.isConnected);
}

async function init() {
    if (initializing) return;
    initializing = true;
    try {
        extension_settings[MODULE] ??= {};
        catalog ??= await loadCatalog();
        for (const pack of catalog.packs) await readPack(pack);

        const saved = currentPack();
        if (!extension_settings[MODULE].activeStyle) {
            extension_settings[MODULE].activeStyle = saved.id;
            saveSettingsDebounced();
        }

        const installedScripts = getScriptsByType(GLOBAL);
        const savedIds = new Set(saved.scriptIds || []);
        const installedCount = installedScripts.filter(script => savedIds.has(script.id)).length;
        if (installedCount !== savedIds.size) {
            await activatePack(saved, { silent: true });
        }

        if (!mount()) {
            if (!observer && document.body) {
                observer = new MutationObserver(() => {
                    mount();
                    if (root?.isConnected && quickLauncher?.isConnected) {
                        observer.disconnect();
                        observer = null;
                    }
                });
                observer.observe(document.body, { childList: true, subtree: true });
            }
        }
    } catch (error) {
        console.error("[sleepy archive] Ошибка запуска:", error);
        notify("Не удалось загрузить sleepy archive. Проверь консоль SillyTavern.", "error");
    } finally {
        initializing = false;
    }
}

eventSource.on(event_types.APP_READY, init);
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
    init();
}
