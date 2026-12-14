import { SpearlyJSGenerator } from '../Generator'
import { humanFileSize, selectOptions } from '../Utils'
import { generateServerContent, generateServerListFromContent, ATTR } from './TestUtils'

const brochure = { url: 'https://files.example/b.pdf', name: 'Brochure <2027>.pdf', size: 1572864, mime: 'application/pdf' }

const fields = (overrides: Partial<Record<string, ATTR['value']>> = {}): ATTR[] => [
    { identifier: 'title', inputType: 'text', value: 'Work A' },
    { identifier: 'featured', inputType: 'boolean', value: 'featured' in overrides ? overrides.featured! : true },
    { identifier: 'usage', inputType: 'select', value: 'usage' in overrides ? overrides.usage! : [{ value: 'web', label: 'Web' }, { value: 'print', label: '印刷' }] },
    { identifier: 'brochure', inputType: 'file', value: 'brochure' in overrides ? overrides.brochure! : brochure },
]

const generate = async (template: string, attrs: ATTR[]) => {
    const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain')
    Object.defineProperty(generator, 'client', {
        value: { getContent: () => Promise.resolve(generateServerContent(attrs, 'alias')) }
    })
    const [html] = await generator.generateContent(template, 'works', 'contentId', { patternName: '' }, false)
    return html
}

describe('boolean: 真偽値', () => {
    it('{%= x %} is true / false', async () => {
        expect(await generate('<p>{%= works_featured %}</p>', fields())).toBe('<p>true</p>')
        expect(await generate('<p>{%= works_featured %}</p>', fields({ featured: 'false' }))).toBe('<p>false</p>')
    })

    it('treats a boolean without a value as off, in {%= x %} and in cms-if / cms-unless', async () => {
        const template = '<div>{%= works_featured %}<b cms-if="works_featured">on</b><i cms-unless="works_featured">off</i></div>'
        expect(await generate(template, fields({ featured: null }))).toBe('<div>false<i>off</i></div>')
    })

    // 🇯🇵 node-html-parser の removeAttribute は他の属性を組み立て直し、`\` を落とし、`.` を含む名前を分けてしまう
    // 🇬🇧 node-html-parser's removeAttribute rebuilds the other attributes, dropping `\` and splitting names with a dot
    it('keeps the other attributes of the element as written', async () => {
        const attributes = `pattern="\\d{3}-\\d{4}" alt="" @click.outside="open = false" x-on:keydown.enter='go("a")' disabled data-x=a/b`

        expect(await generate(`<div><input cms-if="works_featured" ${attributes}></div>`, fields())).toBe(`<div><input ${attributes}></div>`)
        expect(await generate(`<div><input ${attributes} cms-unless="works_featured"></div>`, fields({ featured: false }))).toBe(`<div><input ${attributes}></div>`)
        expect(await generate(`<ul><li ${attributes} cms-option-loop="works_usage">{%= works_usage_#label %}</li></ul>`, fields({ usage: ['web'] })))
            .toBe(`<ul><li ${attributes}>web</li></ul>`)
    })

    it('cms-if keeps the element only when on, cms-unless only when off', async () => {
        const template = '<div><b cms-if="works_featured">PICK UP</b><i cms-unless="works_featured">normal</i></div>'

        expect(await generate(template, fields())).toBe('<div><b>PICK UP</b></div>')
        expect(await generate(template, fields({ featured: false }))).toBe('<div><i>normal</i></div>')
    })

    it('cms-if on another type means "has a value"', async () => {
        const template = '<div><a cms-if="works_brochure" href="{%= works_brochure_#url %}">PDF</a></div>'

        expect(await generate(template, fields())).toBe('<div><a href="https://files.example/b.pdf">PDF</a></div>')
        expect(await generate(template, fields({ brochure: null }))).toBe('<div></div>')
        expect(await generate('<div><p cms-if="works_usage">x</p></div>', fields({ usage: [] }))).toBe('<div></div>')
    })

    it('leaves a condition naming no field of this content for a nested loop', async () => {
        expect(await generate('<div><p cms-if="works_ref_flag">x</p></div>', fields())).toBe('<div><p cms-if="works_ref_flag">x</p></div>')
    })

    it('does not touch templates that use no new attribute', async () => {
        const template = '<div   class=a>{%= works_title %}</div >'
        expect(await generate(template, fields())).toBe('<div   class=a>Work A</div >')
    })
})

describe('select: 選択肢', () => {
    it('{%= x %} lists the labels, _#value the values', async () => {
        expect(await generate('<p>{%= works_usage %}</p><p>{%= works_usage_#value %}</p>', fields())).toBe('<p>Web, 印刷</p><p>web,print</p>')
    })

    it('uses the values as labels when the delivery carries only values', async () => {
        expect(await generate('<p>{%= works_usage %}</p>', fields({ usage: ['web', 'print'] }))).toBe('<p>web, print</p>')
    })

    it('cms-option-loop repeats the element for each option with _#label and _#value', async () => {
        const template = '<ul><li cms-option-loop="works_usage" class="{%= works_usage_#value %}">{%= works_usage_#label %}</li></ul>'

        expect(await generate(template, fields())).toBe('<ul><li class="web">Web</li><li class="print">印刷</li></ul>')
        expect(await generate(template, fields({ usage: [] }))).toBe('<ul></ul>')
    })

    // 🇯🇵 繰り返しの中の表示名と値も、テキストのフィールドと同じ経路（convertFromFieldsValueDefinitions）で入る
    // 🇬🇧 Labels and values inside the loop go through the same path as a text field (convertFromFieldsValueDefinitions)
    it('puts loop labels and values in exactly like a text field, so markup and quotes cannot break out', async () => {
        const nasty = `<script>alert("x")</script> it's`
        const attrs = [
            ...fields({ usage: [{ value: `v"'<script>`, label: nasty }] }),
            { identifier: 'note', inputType: 'text', value: nasty } as ATTR,
            { identifier: 'raw_value', inputType: 'text', value: `v"'<script>` } as ATTR,
        ]

        const loop = await generate('<ul><li cms-option-loop="works_usage" data-v="{%= works_usage_#value %}">{%= works_usage_#label %}</li></ul>', attrs)
        const text = await generate('<ul><li data-v="{%= works_raw_value %}">{%= works_note %}</li></ul>', attrs)

        expect(loop).toBe(text)
        expect(loop).not.toContain('<script>')
    })

    it('marks loop values with data-spear in debug mode, like other fields', async () => {
        const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain')
        Object.defineProperty(generator, 'client', {
            value: { getContent: () => Promise.resolve(generateServerContent(fields(), 'alias')) }
        })
        const [html] = await generator.generateContent('<ul><li cms-option-loop="works_usage">{%= works_usage_#label %}</li></ul>', 'works', 'contentId', { patternName: '' }, true)

        expect(html).toBe('<ul><li><span data-spear="works--alias--usage">Web</span></li><li><span data-spear="works--alias--usage">印刷</span></li></ul>')
    })

    it('expands a cms-option-loop inside another one', async () => {
        const attrs = [...fields({ usage: ['web', 'print'] }), { identifier: 'color', inputType: 'select', value: ['red', 'blue'] } as ATTR]
        const template = '<div><p cms-option-loop="works_usage">{%= works_usage_#label %}:<i cms-option-loop="works_color">{%= works_color_#label %}</i></p></div>'

        expect(await generate(template, attrs)).toBe('<div><p>web:<i>red</i><i>blue</i></p><p>print:<i>red</i><i>blue</i></p></div>')
    })

    it('escapes labels, in the list and in cms-option-loop', async () => {
        const usage = [{ value: 'x', label: '<b>' }]
        expect(await generate('<p>{%= works_usage %}</p>', fields({ usage }))).toBe('<p>&lt;b&gt;</p>')
        expect(await generate('<ul><li cms-option-loop="works_usage">{%= works_usage_#label %}</li></ul>', fields({ usage }))).toBe('<ul><li>&lt;b&gt;</li></ul>')
    })
})

describe('file: ファイル', () => {
    it('gives the URL, name, readable size and MIME type', async () => {
        const template = '<a href="{%= works_brochure_#url %}">{%= works_brochure_#name %} ({%= works_brochure_#size %}, {%= works_brochure_#mime %})</a><p>{%= works_brochure %}</p>'

        expect(await generate(template, fields())).toBe(
            '<a href="https://files.example/b.pdf">Brochure &lt;2027&gt;.pdf (1.5 MB, application/pdf)</a><p>https://files.example/b.pdf</p>'
        )
    })
})

describe('lists and nested loops', () => {
    it('evaluates the conditions per content in a list', async () => {
        const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain')
        Object.defineProperty(generator, 'client', {
            value: {
                getList: () => Promise.resolve(generateServerListFromContent([
                    generateServerContent(fields(), 'a'),
                    generateServerContent(fields({ featured: false }), 'b'),
                ]))
            }
        })

        const html = await generator.generateList('<p>{%= works_title %}<b cms-if="works_featured">!</b></p>', 'works', '', new Map(), false)

        expect(html).toBe('<p>Work A<b>!</b></p><p>Work A</p>')
    })

    it('evaluates the conditions and option loops per content for each generated page', async () => {
        const generator = new SpearlyJSGenerator('apikey', 'domain', 'analyticsDomain')
        Object.defineProperty(generator, 'client', {
            value: {
                getList: () => Promise.resolve(generateServerListFromContent([
                    generateServerContent(fields(), 'a'),
                    generateServerContent(fields({ featured: false, usage: ['print'] }), 'b'),
                ]))
            }
        })

        const pages = await generator.generateEachContentFromList('<p><b cms-if="works_featured">!</b><i cms-option-loop="works_usage">{%= works_usage_#value %}</i></p>', 'works', new Map(), '', false)

        expect(pages.map(page => page.generatedHtml)).toEqual(['<p><b>!</b><i>web</i><i>print</i></p>', '<p><i>print</i></p>'])
    })

    it('evaluates a condition inside cms-loop against the referenced content', async () => {
        const attrs: ATTR[] = [
            { identifier: 'title', inputType: 'text', value: 'parent' },
            { identifier: 'ref', inputType: 'content_type', value: { data: [
                generateServerContent([{ identifier: 'name', inputType: 'text', value: 'on' }, { identifier: 'flag', inputType: 'boolean', value: true }], 's1'),
                generateServerContent([{ identifier: 'name', inputType: 'text', value: 'off' }, { identifier: 'flag', inputType: 'boolean', value: false }], 's2'),
            ] } },
        ]

        const html = await generate('<div><div cms-loop cms-field="ref"><span cms-if="works_ref_flag">{%= works_ref_name %}</span></div></div>', attrs)

        expect(html).toBe('<div><div><span>on</span></div><div></div></div>')
    })
})

describe('helpers', () => {
    it('humanFileSize', () => {
        expect(humanFileSize(512)).toBe('512 B')
        expect(humanFileSize(1536)).toBe('1.5 KB')
        expect(humanFileSize(20 * 1024 * 1024)).toBe('20.0 MB')
        expect(humanFileSize(3 * 1024 * 1024 * 1024)).toBe('3.0 GB')
        // 🇯🇵 丸めたあとの値で単位を上げる 🇬🇧 the unit goes up on the rounded size
        expect(humanFileSize(1023)).toBe('1023 B')
        expect(humanFileSize(1024)).toBe('1.0 KB')
        expect(humanFileSize(1048575)).toBe('1.0 MB')
    })

    it('selectOptions accepts values and { value, label }, and ignores anything else', () => {
        expect(selectOptions(['a', { value: 'b', label: 'B' }, { value: 'c' }, null, 1])).toEqual([
            { value: 'a', label: 'a' }, { value: 'b', label: 'B' }, { value: 'c', label: 'c' }, { value: '1', label: '1' },
        ])
        expect(selectOptions(null)).toEqual([])
    })
})
