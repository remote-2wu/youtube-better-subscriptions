const fs = require('fs');
const path = require('path');
const { loadContentScripts } = require('../helpers/load-source');

const key = 'settings.hide.thumbnails';
const active = () => document.documentElement.classList.contains('ybs-hide-thumbnails');
const feed = fs.readFileSync(path.join(__dirname, '../fixtures/subscription-feed-2026-12-cow.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../../subs.css'), 'utf8');
let ext;
let style;

beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    window.history.replaceState({}, '', '/feed/subscriptions');
    document.body.innerHTML = '<div id="end"></div>' + feed;
    style = document.createElement('style');
    document.head.appendChild(style);
    style.textContent = css;
});

afterEach(() => {
    ext.stopSubs();
    style.remove();
    jest.useRealTimers();
});

async function start(options = {}) {
    ext = loadContentScripts({ ...DEFAULT_SETTINGS, ...options });
    ext.loadMoreVideos = jest.fn();
    await ext.initSubs();
}

test('off by default, follows saves in both directions and stays off away from feeds', async () => {
    await start();
    expect(DEFAULT_SETTINGS[key]).toBe(false);
    expect(active()).toBe(false);
    const save = value => browser.storage.sync.set({ settings: { [key]: value } });
    await save(true);
    expect(active()).toBe(true);
    await save(false);
    expect(active()).toBe(false);
    await save(true);
    ext.stopSubs();
    expect(active()).toBe(false);
    await save(false);
    await save(true);
    expect(active()).toBe(false);
    await ext.initSubs();
    expect(active()).toBe(true);
});

// Check ancestors too: a visible image inside a collapsed link is still lost.
function collapsed(selector, root = document) {
    let node = root.querySelector(selector);
    expect(node).not.toBeNull();
    while (node) {
        if (getComputedStyle(node).display === 'none') return true;
        node = node.parentElement;
    }
    return false;
}

test('collapses video slots while preserving avatars, links, metadata and controls', async () => {
    await start({ [key]: true, 'settings.hide.watched.default': false });
    const card = document.querySelector('a[href*="testCow_001"]').closest('ytd-rich-item-renderer');
    expect(collapsed('.ytLockupViewModelContentImage', card)).toBe(true);
    for (const selector of ['h3 a', 'a[href^="/@"]', 'img.ytSpecAvatarShapeImage',
        '.ytLockupMetadataViewModelMetadata', '#' + MARK_WATCHED_BTN]) {
        expect(collapsed(selector, card)).toBe(false);
    }
    expect(collapsed('.reel-item-endpoint')).toBe(true);
    expect(collapsed('.shortsLockupViewModelHostOutsideMetadataEndpoint')).toBe(false);
    expect(card.querySelector('yt-thumbnail-view-model badge-shape')).not.toBeNull();
    expect(card.querySelector('.ybs-compact-indicators span').textContent).toBe('50:10');
    expect(collapsed('.ybs-compact-indicators', card)).toBe(false);
    expect(card.querySelector('.ybs-compact-indicators progress')).toBeNull();
    await browser.storage.sync.set({ settings: { [key]: false } });
    expect(collapsed('.ytLockupViewModelContentImage', card)).toBe(false);
    expect(document.querySelector('.ybs-compact-indicators')).toBeNull();
});

test('late preview hosts and legacy slots collapse without affecting other images or players', async () => {
    await start({ [key]: true });
    document.body.insertAdjacentHTML('beforeend', `
        <ytd-video-renderer>
            <div id="dismissible"><div id="thumbnail"><ytd-thumbnail></ytd-thumbnail></div></div>
            <div id="channel-thumbnail"><img id="avatar"></div>
        </ytd-video-renderer>
        <ytd-rich-item-renderer>
            <a class="ytLockupViewModelContentImage" href="/@Example"><img id="channel"></a>
            <a class="yt-lockup-view-model__content-image" href="/watch?v=example"></a>
            <img id="other">
        </ytd-rich-item-renderer>
        <ytd-video-preview></ytd-video-preview><div id="video-preview"></div>
        <ytd-moving-thumbnail-renderer></ytd-moving-thumbnail-renderer><video id="player"></video>`);
    const slots = ['#dismissible > #thumbnail', '.yt-lockup-view-model__content-image',
        'ytd-video-preview', '#video-preview', 'ytd-moving-thumbnail-renderer'];
    for (const selector of slots) expect(collapsed(selector)).toBe(true);
    for (const selector of ['#avatar', '#channel', '#other', '#player']) {
        expect(collapsed(selector)).toBe(false);
    }
    ext.stopSubs();
    for (const selector of slots) expect(collapsed(selector)).toBe(false);
});

test('horizontal playlist rows lose the image column and retain linked metadata', async () => {
    window.history.replaceState({}, '', '/playlist?list=example');
    document.body.innerHTML = fs.readFileSync(path.join(__dirname, '../fixtures/playlist-2026-11.html'), 'utf8');
    await start({ [key]: true, 'settings.hide.watched.default': false });
    expect(collapsed('.ytLockupViewModelContentImage')).toBe(true);
    expect(collapsed('h3 a[href^="/watch?"]')).toBe(false);
    expect(document.querySelector('.ybs-compact-indicators span').textContent).toBe('8:57');
    expect(collapsed('img.ytSpecAvatarShapeImage')).toBe(false);
    expect(collapsed('a[href^="/@"]')).toBe(false);
});

test('toggling artwork leaves publication-age and watched counts intact', async () => {
    document.body.innerHTML = '<div id="end"></div>' + feed.split('\n').map(line => line.includes('testCow_001')
        ? line.replace('5 hours ago', '1 week ago').replace('5 hr ago', '1 week ago')
        : line).join('\n');
    browser._setLocalStore({ wtestCow_002: 1000 });
    await start({ 'settings.hide.older': true });
    const counts = { older: 1, watched: 1 };
    expect(ext.getPopupStatus().counts).toEqual(counts);
    await browser.storage.sync.set({ settings: { 'settings.hide.older': true, [key]: true } });
    expect(active()).toBe(true);
    expect(ext.getPopupStatus().counts).toEqual(counts);
});

test('live enable mirrors progress and the existing scan refreshes reused cards', async () => {
    await start({ 'settings.hide.watched.default': false, 'settings.mark.watched.youtube.watched': false });
    const card = document.querySelector('a[href*="testCow_001"]').closest('ytd-rich-item-renderer');
    const slot = card.querySelector('yt-thumbnail-view-model');
    const segment = document.createElement('div');
    segment.className = 'ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment';
    segment.style.width = '46%';
    slot.appendChild(segment);
    expect(card.querySelector('.ybs-compact-indicators')).toBeNull();
    await browser.storage.sync.set({ settings: { [key]: true } });
    const bar = () => card.querySelector('.ybs-compact-indicators progress');
    expect(bar().value).toBe(46);
    expect(bar().max).toBe(100);
    expect(collapsed('.ybs-compact-indicators progress', card)).toBe(false);
    expect(collapsed('yt-thumbnail-view-model', card)).toBe(true);
    segment.style.width = '73.5%';
    ext.removeWatchedAndAddButton();
    expect(bar().value).toBe(73.5);
    expect(card.querySelectorAll('.ybs-compact-indicators')).toHaveLength(1);
    card.querySelectorAll('a[href^="/watch"]').forEach(a => a.href = '/watch?v=testCow_099');
    segment.remove();
    slot.querySelector('.ytBadgeShapeText').textContent = 'LIVE';
    ext.removeWatchedAndAddButton();
    expect(card.querySelector('.ybs-compact-indicators')).toBeNull();
    ext.stopSubs();
    expect(document.querySelector('.ybs-compact-indicators')).toBeNull();
});

test('legacy progress works without a duration and ignores non-percentage widths', async () => {
    await start({ [key]: true, 'settings.hide.watched.default': false });
    const card = document.querySelector('a[href*="testCow_001"]').closest('ytd-rich-item-renderer');
    const slot = card.querySelector('yt-thumbnail-view-model');
    slot.innerHTML = '<ytd-thumbnail-overlay-resume-playback-renderer>' +
        '<div id="progress" style="width: 25%"></div></ytd-thumbnail-overlay-resume-playback-renderer>';
    ext.removeWatchedAndAddButton();
    expect(card.querySelector('.ybs-compact-indicators progress').value).toBe(25);
    expect(card.querySelector('.ybs-compact-indicators span')).toBeNull();
    slot.querySelector('#progress').style.width = '50px';
    ext.removeWatchedAndAddButton();
    expect(card.querySelector('.ybs-compact-indicators')).toBeNull();
});
