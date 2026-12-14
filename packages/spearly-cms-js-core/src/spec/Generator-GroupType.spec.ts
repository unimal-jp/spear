import { SpearlyJSGenerator, SpearlyJSGeneratorOption } from '../Generator'
import { getCustomDateString } from '../Utils'
import { generateServerContent, ATTR } from './TestUtils'

// The delivery of cms-api #3032 as @spearly/sdk-js hands it over: an object without repeats, an
// array with repeats, child values in the single types' shapes, and the child definitions in
// `groupFields`. The SDK camelizes every key, so the child `due_date` arrives as `dueDate`.
// The expected strings are shared with spearly-cms-embed-js (tests/unit/field-types-group.test.mjs).
const stepFields = [
    { identifier: 'title', inputType: 'text' },
    { identifier: 'done', inputType: 'boolean' },
    { identifier: 'kind', inputType: 'select' },
    { identifier: 'doc', inputType: 'file' },
    { identifier: 'body', inputType: 'rich_text' },
    { identifier: 'due_date', inputType: 'calendar' },
    { identifier: 'photo', inputType: 'image' },
    { identifier: 'count', inputType: 'number' },
]
const steps = [
    {
        title: 'Step 1', done: true, kind: [{ value: 'news', label: 'お知らせ' }],
        doc: { url: 'https://files.example/1.pdf', name: 'one.pdf', size: 2048, mime: 'application/pdf' },
        body: '<p>first</p>', dueDate: '2027-01-29T10:30:00+09:00', photo: 'https://images.example/1.png', count: 3,
    },
    { title: 'Step <2>', done: false, kind: [], doc: null, body: '<p>second</p>', dueDate: null, photo: null, count: null },
]
const infoFields = [
    { identifier: 'address', inputType: 'text' },
    { identifier: 'open', inputType: 'boolean' },
    { identifier: 'tags', inputType: 'select' },
    { identifier: 'note', inputType: 'text' },
]
const info = { address: 'Tokyo & Osaka', open: true, tags: ['a', 'b'], note: null }

const group = (identifier: string, value: unknown, groupFields?: { identifier: string; inputType: string }[]): ATTR =>
    ({ identifier, inputType: 'group' as ATTR['inputType'], value: value as ATTR['value'], ...(groupFields ? { groupFields } : {}) })

const fields = (overrides: { steps?: unknown; info?: unknown; extra?: ATTR[] } = {}): ATTR[] => [
    { identifier: 'title', inputType: 'text', value: 'Work A' },
    group('steps', 'steps' in overrides ? overrides.steps : steps, stepFields),
    group('info', 'info' in overrides ? overrides.info : info, infoFields),
    ...(overrides.extra || []),
]

// One date format for both Spear and the embed, so the expected strings can be shared.
const options = {
    dateFormatter: (date: Date, dateOnly?: boolean) => getCustomDateString(dateOnly ? 'YYYY-MM-DD' : 'YYYY-MM-DD hh:mm', date),
} as SpearlyJSGeneratorOption

const generate = async (template: string, attrs: ATTR[], debug = false) => {
    const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain', options)
    Object.defineProperty(generator, 'client', {
        value: { getContent: () => Promise.resolve(generateServerContent(attrs, 'alias')) }
    })
    const [html] = await generator.generateContent(template, 'works', 'contentId', { patternName: '' }, debug)
    return html
}

describe('group without repeats: {%= x_#child %}', () => {
    it('puts each child in like its single type', async () => {
        expect(await generate('<p>{%= works_info_#address %} / {%= works_info_#open %} / {%= works_info_#tags %}</p>', fields()))
            .toBe('<p>Tokyo &amp; Osaka / true / a, b</p>')
    })

    it('cms-option-loop / cms-if / cms-unless on children', async () => {
        expect(await generate('<ul><li cms-option-loop="works_info_#tags">{%= works_info_#tags_#label %}</li></ul>', fields()))
            .toBe('<ul><li>a</li><li>b</li></ul>')
        expect(await generate('<div><b cms-if="works_info_#open">open</b><i cms-if="works_info_#note">note</i><s cms-unless="works_info_#open">closed</s></div>', fields()))
            .toBe('<div><b>open</b></div>')
    })

    it('renders cms-group-loop once, and nothing for an empty group', async () => {
        const template = '<div cms-group-loop="works_info">{%= works_info_#address %}</div>'
        expect(await generate(template, fields())).toBe('<div>Tokyo &amp; Osaka</div>')
        expect(await generate(template, fields({ info: null }))).toBe('')
        expect(await generate('<div><p cms-if="works_info">x</p></div>', fields({ info: null }))).toBe('<div></div>')
    })
})

describe('group with repeats: cms-group-loop', () => {
    const template = '<ol><li cms-group-loop="works_steps">{%= works_steps_#title %}<b cms-if="works_steps_#done">✓</b>'
        + '<a cms-if="works_steps_#doc" href="{%= works_steps_#doc_#url %}">{%= works_steps_#doc_#name %} ({%= works_steps_#doc_#size %})</a>'
        + '<span cms-option-loop="works_steps_#kind">{%= works_steps_#kind_#label %}</span></li></ol>'

    it('repeats the element per item, with every child type', async () => {
        expect(await generate(template, fields())).toBe(
            '<ol><li>Step 1<b>✓</b><a href="https://files.example/1.pdf">one.pdf (2.0 KB)</a><span>お知らせ</span></li>'
            + '<li>Step &lt;2&gt;</li></ol>'
        )
        expect(await generate(template, fields({ steps: [] }))).toBe('<ol></ol>')
    })

    it('puts rich text, image, number and calendar children in like their single types', async () => {
        expect(await generate('<div cms-group-loop="works_steps">{%= works_steps_#body %}<img src="{%= works_steps_#photo %}">{%= works_steps_#count %} {%= works_steps_#due_date %} {%= works_steps_#due_date_#date_only %}</div>', fields()))
            .toBe('<div><p>first</p><img src="https://images.example/1.png">3 2027-01-29 10:30 2027-01-29</div>'
                + '<div><p>second</p><img src="{%= works_steps_#item1_#photo %}">{%= works_steps_#item1_#count %} {%= works_steps_#item1_#due_date %} {%= works_steps_#item1_#due_date_#date_only %}</div>')
    })

    // 🇯🇵 子の画像は単体の画像と同じ出力（Spear は URL をエスケープしない）。埋め込み JS は単体の画像をエスケープするので、この例は共有しない
    // 🇬🇧 An image child renders like a single image (Spear does not escape URLs); the embed escapes single images, so this one is not shared
    it('renders an image child exactly like an image field', async () => {
        const url = 'https://images.example/1.png?w=100&h=50'
        const attrs = fields({ steps: [{ photo: url }], extra: [{ identifier: 'cover', inputType: 'image', value: url }] })

        expect(await generate('<img cms-group-loop="works_steps" src="{%= works_steps_#photo %}">', attrs))
            .toBe(await generate('<img src="{%= works_cover %}">', attrs))
    })

    it('escapes child values exactly like a text field, so markup and quotes cannot break out', async () => {
        const nasty = `<script>alert("x")</script> it's`
        const attrs = fields({
            steps: [{ title: nasty, kind: [{ value: nasty, label: nasty }] }],
            extra: [{ identifier: 'note', inputType: 'text', value: nasty }],
        })

        const loop = await generate('<li cms-group-loop="works_steps" data-t="{%= works_steps_#title %}">{%= works_steps_#title %}<i cms-option-loop="works_steps_#kind">{%= works_steps_#kind_#label %}</i></li>', attrs)
        const text = await generate('<li data-t="{%= works_note %}">{%= works_note %}<i>{%= works_note %}</i></li>', attrs)

        expect(loop).toBe(text)
        expect(loop).not.toContain('<script>')
    })

    it('marks child values with data-spear in debug mode, like other fields', async () => {
        expect(await generate('<li cms-group-loop="works_steps">{%= works_steps_#title %}</li>', fields(), true))
            .toBe('<li><span data-spear="works--alias--steps">Step 1</span></li><li><span data-spear="works--alias--steps">Step &lt;2&gt;</span></li>')
    })

    it('expands a cms-group-loop inside the cms-group-loop of a group without repeats', async () => {
        expect(await generate('<section cms-group-loop="works_info">{%= works_info_#address %}<ol><li cms-group-loop="works_steps">{%= works_steps_#title %}</li></ol></section>', fields()))
            .toBe('<section>Tokyo &amp; Osaka<ol><li>Step 1</li><li>Step &lt;2&gt;</li></ol></section>')
    })

    // 🇯🇵 #217 と同じく、属性を取り除いても他の属性は書いたまま残る 🇬🇧 as in #217, the other attributes stay as written
    it('keeps the other attributes of the element as written', async () => {
        const attributes = `pattern="\\d+" @click.prevent="go()" x-on:keydown.enter='go("a")' disabled`
        expect(await generate(`<input cms-group-loop="works_steps" ${attributes} value="{%= works_steps_#title %}">`, fields({ steps: [{ title: 'a' }] })))
            .toBe(`<input ${attributes} value="a">`)
    })

    it('treats a boolean child without a value as off', async () => {
        expect(await generate('<li cms-group-loop="works_steps">{%= works_steps_#done %}<i cms-unless="works_steps_#done">todo</i></li>', fields({ steps: [{ title: 'a' }] })))
            .toBe('<li>false<i>todo</i></li>')
    })

    it('gives "[Fail to convert time]" for a calendar child when the date formatter throws, like a calendar field', async () => {
        const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain', {
            dateFormatter: () => { throw new Error('format') },
        } as unknown as SpearlyJSGeneratorOption)
        Object.defineProperty(generator, 'client', {
            value: { getContent: () => Promise.resolve(generateServerContent(fields({ steps: [{ dueDate: '2027-01-29T10:30:00+09:00' }] }), 'alias')) }
        })
        const [html] = await generator.generateContent('<p cms-group-loop="works_steps">{%= works_steps_#due_date %}|{%= works_steps_#due_date_#date_only %}</p>', 'works', 'contentId', { patternName: '' }, false)

        expect(html).toBe('<p>[Fail to convert time]2027-01-29T10:30:00+09:00|[Fail to convert time]2027-01-29T10:30:00+09:00</p>')
    })

    it('repeats a group of the content referenced by cms-loop with its own prefix', async () => {
        const attrs: ATTR[] = [
            { identifier: 'title', inputType: 'text', value: 'parent' },
            { identifier: 'ref', inputType: 'content_type', value: { data: [
                generateServerContent([group('steps', [{ title: 'r1' }, { title: 'r2' }], stepFields)], 's1'),
            ] } },
        ]

        expect(await generate('<div><div cms-loop cms-field="ref"><i cms-group-loop="works_ref_steps">{%= works_ref_steps_#title %}</i></div></div>', attrs))
            .toBe('<div><div><i>r1</i><i>r2</i></div></div>')
    })

    it('leaves a cms-group-loop naming no group of this content alone', async () => {
        expect(await generate('<li cms-group-loop="works_ref_steps">x</li>', fields())).toBe('<li cms-group-loop="works_ref_steps">x</li>')
    })
})

describe('older deliveries without groupFields', () => {
    it('reads the child types from the values, escaping strings like text', async () => {
        const attrs = [group('info', { address: '<b>Tokyo</b>', open: false, tags: ['a'] })]

        expect(await generate('<p>{%= works_info_#address %} / {%= works_info_#open %} / {%= works_info_#tags %}</p><i cms-unless="works_info_#open">closed</i>', attrs))
            .toBe('<p>&lt;b&gt;Tokyo&lt;/b&gt; / false / a</p><i>closed</i>')
    })
})
