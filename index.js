import { eventSource, event_types, reloadCurrentChat, saveSettingsDebounced } from "../../../script.js";
import { extension_settings } from "../../../extensions.js";
import { getScriptsByType, saveScriptsByType, SCRIPT_TYPES } from "../../../extensions/regex/engine.js";

const MODULE = "sleepy_archive";
const CATALOG_URL = new URL("./catalog.json", import.meta.url);
const GLOBAL = SCRIPT_TYPES.GLOBAL;

let catalog;
let root;
let busy = false;
let initializing = false;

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

function setPackScripts(packScripts) {
    const current = getScriptsByType(GLOBAL);
    const incomingIds = new Set(packScripts.map(script => script.id));
    const oldById = new Map(current.map(script => [script.id, script]));
    const replacements = packScripts.map(script => {
        const old = oldById.get(script.id);
        return { ...script, disabled: old ? Boolean(old.disabled) : Boolean(script.disabled) };
    });
    const kept = current.filter(script => !incomingIds.has(script.id));
    return saveScriptsByType([...kept, ...replacements], GLOBAL);
}

async function activatePack(pack, preserveDisabled = true) {
    if (busy) return;
    busy = true;
    try {
        const scripts = await readPack(pack);
        const current = getScriptsByType(GLOBAL);
        const oldById = new Map(current.map(script => [script.id, script]));
        const replacements = scripts.map(script => ({
            ...script,
            disabled: preserveDisabled && oldById.has(script.id)
                ? Boolean(oldById.get(script.id).disabled)
                : Boolean(script.disabled),
        }));
        const ids = new Set(replacements.map(script => script.id));
        const kept = current.filter(script => !ids.has(script.id));
        await saveScriptsByType([...kept, ...replacements], GLOBAL);
        extension_settings[MODULE].activeStyle = pack.id;
        saveSettingsDebounced();
        render();
        await refreshChat();
        notify(`Оформление «${pack.name}» включено.`, "success");
    } catch (error) {
        console.error("[sleepy archive] Не удалось переключить оформление:", error);
        notify("Не удалось переключить оформление. Подробности — в консоли.", "error");
    } finally {
        busy = false;
    }
}

async function refreshChat() {
    try {
        if (typeof reloadCurrentChat === "function") await reloadCurrentChat();
    } catch (error) {
        console.warn("[sleepy archive] Обнови текущий чат, чтобы увидеть изменения.", error);
    }
}

function currentPack() {
    return catalog.packs.find(pack => pack.id === extension_settings[MODULE].activeStyle) ?? catalog.packs[0];
}

function render() {
    if (!root || !catalog) return;
    root.replaceChildren();

    const header = document.createElement("div");
    header.className = "sleepy-archive__heading";
    header.innerHTML = `
      <div class="sleepy-archive__sigil" aria-hidden="true">☾</div>
      <div class="sleepy-archive__heading-copy">
        <div class="sleepy-archive__eyebrow">a little library of appearances</div>
        <div class="sleepy-archive__title">sleepy archive</div>
        <div class="sleepy-archive__subtitle">коллекция regex-оформлений</div>
      </div>
      <span class="sleepy-archive__sparkle" aria-hidden="true">✧</span>`;
    root.append(header);

    const body = document.createElement("div");
    body.className = "sleepy-archive__body";

    const intro = document.createElement("p");
    intro.className = "sleepy-archive__intro";
    intro.textContent = "Выбери одну палитру. Варианты используют общие Regex ID, поэтому одновременно активна только одна цветовая версия.";
    body.append(intro);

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
        const dot = document.createElement("span");
        dot.className = "sleepy-archive__choice-dot";
        const copy = document.createElement("span");
        copy.className = "sleepy-archive__choice-copy";
        const name = document.createElement("span");
        name.className = "sleepy-archive__choice-name";
        name.textContent = pack.name;
        const sub = document.createElement("span");
        sub.className = "sleepy-archive__choice-subtitle";
        sub.textContent = pack.subtitle || "";
        copy.append(name, sub);
        const mark = document.createElement("span");
        mark.className = "sleepy-archive__choice-mark";
        mark.textContent = selected ? "✓" : "✧";
        button.append(dot, copy, mark);
        button.disabled = busy || selected;
        button.addEventListener("click", () => activatePack(pack));
        choices.append(button);
    }
    body.append(choices);

    const card = document.createElement("article");
    card.className = "sleepy-archive__pack";
    const top = document.createElement("div");
    top.className = "sleepy-archive__pack-top";
    const titleWrap = document.createElement("div");
    const title = document.createElement("div");
    title.className = "sleepy-archive__pack-title";
    title.textContent = active.name;
    const description = document.createElement("div");
    description.className = "sleepy-archive__pack-description";
    description.textContent = active.description || "";
    titleWrap.append(title, description);
    top.append(titleWrap);
    card.append(top);

    const current = getScriptsByType(GLOBAL);
    const ids = new Set(active.scriptIds || []);
    const scripts = current.filter(script => ids.has(script.id));
    const toolbar = document.createElement("div");
    toolbar.className = "sleepy-archive__toolbar";

    const allOn = document.createElement("button");
    allOn.type = "button";
    allOn.className = "sleepy-archive__action";
    allOn.textContent = "включить все";
    allOn.disabled = busy;
    allOn.addEventListener("click", async () => {
        scripts.forEach(script => { script.disabled = false; });
        await saveScriptsByType(current, GLOBAL);
        render();
        await refreshChat();
    });

    const allOff = document.createElement("button");
    allOff.type = "button";
    allOff.className = "sleepy-archive__action sleepy-archive__action--quiet";
    allOff.textContent = "выключить все";
    allOff.disabled = busy;
    allOff.addEventListener("click", async () => {
        scripts.forEach(script => { script.disabled = true; });
        await saveScriptsByType(current, GLOBAL);
        render();
        await refreshChat();
    });
    toolbar.append(allOn, allOff);
    card.append(toolbar);

    const counter = document.createElement("div");
    counter.className = "sleepy-archive__counter";
    const updateCounter = () => {
        counter.textContent = `${scripts.filter(script => !script.disabled).length} / ${scripts.length} включено`;
    };
    updateCounter();
    card.append(counter);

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
    card.append(list);
    body.append(card);

    const footer = document.createElement("div");
    footer.className = "sleepy-archive__footer";
    footer.textContent = "୨୧  настройки сохраняются автоматически  ୨୧";
    body.append(footer);
    root.append(body);
}

async function init() {
    if (root || initializing) return;
    initializing = true;
    try {
        catalog = await loadCatalog();
        extension_settings[MODULE] ??= {};
        const savedId = extension_settings[MODULE].activeStyle;
        const initial = catalog.packs.find(pack => pack.id === savedId) ?? catalog.packs[0];
        await readPack(initial);
        const current = getScriptsByType(GLOBAL);
        const ids = new Set(initial.scriptIds);
        const existing = current.filter(script => ids.has(script.id));
        if (existing.length !== initial.scriptIds.length) {
            await activatePack(initial, true);
        } else {
            render();
        }

        const target = document.querySelector("#extensions_settings") || document.querySelector("#extensions_settings2");
        if (!target) return;
        root = document.createElement("section");
        root.id = "sleepy_archive_settings";
        root.className = "sleepy-archive";
        target.append(root);
        render();
    } catch (error) {
        console.error("[sleepy archive] Ошибка запуска:", error);
        notify("Не удалось загрузить библиотеку Regex. Подробности — в консоли.", "error");
    } finally {
        initializing = false;
    }
}

eventSource.on(event_types.APP_READY, init);
if (document.readyState !== "loading") init();
