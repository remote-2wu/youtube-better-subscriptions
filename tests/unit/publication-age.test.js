const { loadSource } = require('../helpers/load-source');

describe('publication age', () => {
    let context, item, date;

    beforeEach(() => {
        context = loadSource('videos/Video.js', { settings: { ...DEFAULT_SETTINGS } });
        item = document.createElement('div');
        item.innerHTML = '<a href="/watch?v=test">10 years ago</a>' +
            '<span class="yt-content-metadata-view-model__metadata-text">3 views</span>' +
            '<span class="yt-content-metadata-view-model__metadata-text"></span>';
        date = item.lastElementChild;
    });

    test.each([
        [0, '10 years ago', null],
        [1, '23 hours ago', null],
        [1, '24 hours ago', 'older'],
        [1, '1 day ago', 'older'],
        [7, '6 days ago', null],
        [7, '7 days ago', 'older'],
        [7, '1 week ago', 'older'],
        [14, '1 week ago', null],
        [14, '13 days ago', null],
        [14, '14 days ago', 'older'],
        [14, '2 weeks ago', 'older'],
        [30, '4 weeks ago', null],
        [30, '29 days ago', null],
        [30, '30 days ago', 'older'],
        [30, '1 month ago', 'older'],
        [30, '1 year ago', 'older'],
        [7, 'Scheduled in 2 weeks', null],
        [7, '2 weeks', null],
        [7, '', null],
        [99, '2 years ago', null],
    ])('cutoff %i, label "%s" gives %s', (cutoff, label, reason) => {
        context.settings['settings.hide.older'] = true;
        context.settings['settings.hide.older.cutoff'] = cutoff;
        date.textContent = label;
        expect(context.ageHideReason(item)).toBe(reason);
    });

    test.each([
        ['Streamed 1 week ago', 7], ['1 wk ago', 7], ['vor einer Woche', 7],
        ['vor 2 Wochen', 14], ['hace una semana', 7], ['hace 1 mes', 30],
        ['před 1 týdnem', 7], ['před 2 týdny', 14], ['před 3 měsíci', 90],
    ])('reads %s in legacy metadata', (label, days) => {
        date.className = 'inline-metadata-item';
        date.textContent = label;
        expect(context.publicationAge(item).days).toBe(days);
    });

    test.each(['2025-01-01', 'il y a 2 semaines', '昨日', 'Scheduled for tomorrow', '2 weeks'])(
        'unsupported date "%s" stays visible with both filters enabled', label => {
            context.settings['settings.hide.older'] = true;
            context.settings['settings.hide.without.timestamp'] = true;
            date.textContent = label;
            expect(context.ageHideReason(item)).toBeNull();
            date.textContent = '';
            date.setAttribute('aria-label', label);
            expect(context.ageHideReason(item)).toBeNull();
        });

    test('both filters default off and missing timestamps are independent of age', () => {
        date.textContent = '1 year ago';
        expect(context.ageHideReason(item)).toBeNull();
        date.textContent = '';
        expect(context.ageHideReason(item)).toBeNull();
        context.settings['settings.hide.without.timestamp'] = true;
        expect(context.ageHideReason(item)).toBe('no-timestamp');
        date.setAttribute('aria-label', '1 year ago');
        expect(context.ageHideReason(item)).toBeNull();
        item.innerHTML = '<yt-lockup-view-model><a href="/watch?v=test"></a></yt-lockup-view-model>';
        expect(context.ageHideReason(item)).toBeNull();
    });
});
