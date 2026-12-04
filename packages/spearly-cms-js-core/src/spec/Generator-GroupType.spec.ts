import { SpearlyJSGenerator } from '../Generator'
import { generateServerContent, ATTR } from './TestUtils'

// The delivery of cms-api #3032: an object without repeats, an array with repeats; child
// values in the single types' shapes (boolean, select array, file object or null, strings).
const steps = [
    { title: 'Step 1', done: true, kind: [{ value: 'news', label: 'お知らせ' }], doc: { url: 'https://files.example/1.pdf', name: 'one.pdf', size: 2048, mime: 'application/pdf' }, body: '<p>first</p>' },
    { title: 'Step <2>', done: false, kind: [], doc: null, body: '<p>second</p>' },
]
const info = { address: 'Tokyo & Osaka', open: true, tags: ['a', 'b'], count: 3, note: null }

const fields = (overrides: { steps?: unknown; info?: unknown } = {}): ATTR[] => [
    { identifier: 'title', inputType: 'text', value: 'Work A' },
    { identifier: 'steps', inputType: 'group' as ATTR['inputType'], value: ('steps' in overrides ? overrides.steps : steps) as ATTR['value'] },
    { identifier: 'info', inputType: 'group' as ATTR['inputType'], value: ('info' in overrides ? overrides.info : info) as ATTR['value'] },
]

const generate = async (template: string, attrs: ATTR[], debug = false) => {
    const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain')
    Object.defineProperty(generator, 'client', {
        value: { getContent: () => Promise.resolve(generateServerContent(attrs, 'alias')) }
    })
    const [html] = await generator.generateContent(template, 'works', 'contentId', { patternName: '' }, debug)
    return html
}

describe('group without repeats: {%= x_#child %}', () => {
    it('puts each child in, escaping strings like a text field', async () => {
        expect(await generate('<p>{%= works_info_#address %} / {%= works_info_#open %} / {%= works_info_#count %}</p>', fields()))
            .toBe('<p>Tokyo &amp; Osaka / true / 3</p>')
    })

    it('treats an array child like a select', async () => {
        expect(await generate('<p>{%= works_info_#tags %}</p><ul><li cms-option-loop="works_info_#tags">{%= works_info_#tags_#label %}</li></ul>', fields()))
            .toBe('<p>a, b</p><ul><li>a</li><li>b</li></ul>')
    })

    it('cms-if / cms-unless on children', async () => {
        expect(await generate('<div><b cms-if="works_info_#open">open</b><i cms-if="works_info_#note">note</i><s cms-unless="works_info_#open">closed</s></div>', fields()))
            .toBe('<div><b>open</b></div>')
    })

    it('renders cms-group-loop once for a group without repeats, and not at all when it is empty', async () => {
        const template = '<div cms-group-loop="works_info">{%= works_info_#address %}</div>'
        expect(await generate(template, fields())).toBe('<div>Tokyo &amp; Osaka</div>')
        expect(await generate(template, fields({ info: null }))).toBe('')
    })

    it('gives nothing for a missing group', async () => {
        expect(await generate('<div><p cms-if="works_info">{%= works_info_#address %}</p></div>', fields({ info: null }))).toBe('<div></div>')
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
    })

    it('removes the element when there are no items', async () => {
        expect(await generate(template, fields({ steps: [] }))).toBe('<ol></ol>')
    })

    it('puts a rich text child in raw only with _#html', async () => {
        expect(await generate('<div cms-group-loop="works_steps">{%= works_steps_#body_#html %}|{%= works_steps_#body %}</div>', fields()))
            .toBe('<div><p>first</p>|&lt;p&gt;first&lt;/p&gt;</div><div><p>second</p>|&lt;p&gt;second&lt;/p&gt;</div>')
    })

    it('escapes child values exactly like a text field, so markup and quotes cannot break out', async () => {
        const nasty = `<script>alert("x")</script> it's`
        const attrs: ATTR[] = [
            ...fields({ steps: [{ title: nasty, kind: [{ value: nasty, label: nasty }] }] }),
            { identifier: 'note', inputType: 'text', value: nasty },
        ]

        const loop = await generate('<li cms-group-loop="works_steps" data-t="{%= works_steps_#title %}">{%= works_steps_#title %}<i cms-option-loop="works_steps_#kind">{%= works_steps_#kind_#label %}</i></li>', attrs)
        const text = await generate('<li data-t="{%= works_note %}">{%= works_note %}<i>{%= works_note %}</i></li>', attrs)

        expect(loop).toBe(text)
        expect(loop).not.toContain('<script>')
    })

    it('marks child values with data-spear in debug mode, like other fields', async () => {
        expect(await generate('<li cms-group-loop="works_steps">{%= works_steps_#title %}</li>', fields(), true))
            .toBe('<li><span data-spear="works--alias--steps">Step 1</span></li><li><span data-spear="works--alias--steps">Step &lt;2&gt;</span></li>')
    })

    it('leaves a cms-group-loop naming no group of this content alone', async () => {
        expect(await generate('<li cms-group-loop="works_ref_steps">x</li>', fields())).toBe('<li cms-group-loop="works_ref_steps">x</li>')
    })
})
