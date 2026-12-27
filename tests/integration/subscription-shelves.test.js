const fs = require('fs');
const path = require('path');
const { loadContentScripts } = require('../helpers/load-source');

const feed = fs.readFileSync(path.join(__dirname, '../fixtures/subscription-feed-2026-12-cow.html'), 'utf8');
const options = (shorts, relevant) => ({
    'settings.hide.shorts': shorts,
    'settings.hide.most.relevant': relevant,
    'settings.hide.watched.default': false,
});
const save = (...flags) => browser.storage.sync.set({ settings: options(...flags) });
const hidden = section => getComputedStyle(section).display === 'none';
let ext, grid, relevant, shorts;

async function start(...flags) {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    window.history.replaceState({}, '', '/feed/subscriptions');
    document.body.innerHTML = '<div id="end"></div>' + feed;
    grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    [relevant, shorts] = grid.querySelectorAll(':scope > ytd-rich-section-renderer');
    for (const section of [relevant, shorts]) {
        section.insertAdjacentHTML('beforeend', '<hr><button>Show more</button><a>View all</a>');
    }
    ext = loadContentScripts({ ...DEFAULT_SETTINGS, ...options(...flags) });
    ext.loadMoreVideos = jest.fn();
    await ext.initSubs();
}

afterEach(() => {
    ext.stopSubs();
    window.history.replaceState({}, '', '/');
    jest.useRealTimers();
});

test.each([[false, false], [true, false], [false, true], [true, true]])(
    'entire sections follow independent settings (Shorts %s, Most Relevant %s)', async (s, r) => {
        await start(s, r);
        expect(hidden(shorts)).toBe(s);
        expect(hidden(relevant)).toBe(r);
        expect(hidden(grid.querySelector(':scope > ytd-rich-item-renderer'))).toBe(false);
        await save(!s, !r);
        expect(hidden(shorts)).toBe(!s);
        expect(hidden(relevant)).toBe(!r);
        await save(false, false);
        expect(hidden(shorts.querySelector('ytd-rich-item-renderer'))).toBe(false);
        expect(hidden(shorts)).toBe(false);
        expect(hidden(relevant)).toBe(false);
    });

test('late heading, marker changes and reuse restore the original display', async () => {
    await start(true, true);
    const section = document.createElement('ytd-rich-section-renderer');
    section.style.display = 'flex';
    section.innerHTML = '<div id="content"><ytd-rich-shelf-renderer><div id="rich-shelf-header">' +
        '<span id="title">Latest</span></div><button>Show more</button><a>View all</a>' +
        '<ytd-rich-item-renderer><h2>Most relevant</h2></ytd-rich-item-renderer></ytd-rich-shelf-renderer></div>';
    grid.append(section);
    await Promise.resolve();
    expect(hidden(section)).toBe(false);
    const title = section.querySelector('#title').firstChild;
    title.data = ' Most   Relevant ';
    await Promise.resolve();
    expect(hidden(section)).toBe(true);
    title.data = 'Latest';
    await Promise.resolve();
    expect(section.style.display).toBe('flex');
    const shelf = section.querySelector('ytd-rich-shelf-renderer');
    shelf.setAttribute('is-shorts', '');
    await Promise.resolve();
    expect(hidden(section)).toBe(true);
    shelf.removeAttribute('is-shorts');
    await Promise.resolve();
    expect(section.style.display).toBe('flex');
});

test('teardown releases detached shelves and home does not inherit section hides', async () => {
    await start(true, true);
    shorts.remove();
    ext.stopSubs();
    expect(hidden(shorts)).toBe(false);
    expect(hidden(relevant)).toBe(false);
    window.history.replaceState({}, '', '/');
    grid.append(shorts);
    await save(false, true);
    await ext.initSubs();
    expect(hidden(relevant)).toBe(false);
    expect(hidden(shorts)).toBe(false);
});

test('cached browse pages and sections shared with another video are left alone', async () => {
    await start(false, true);
    const browse = document.createElement('ytd-browse');
    browse.hidden = true;
    grid.parentElement.before(browse);
    browse.append(grid.parentElement);
    await Promise.resolve();
    expect(hidden(relevant)).toBe(false);
    browse.hidden = false;
    await Promise.resolve();
    expect(hidden(relevant)).toBe(true);
    relevant.append(grid.querySelector(':scope > ytd-rich-item-renderer'));
    await Promise.resolve();
    expect(hidden(relevant)).toBe(false);
});
