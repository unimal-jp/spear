import { HTMLElement, parse } from 'node-html-parser';
import type { FieldTypeAll } from '@spearly/sdk-js';
import { booleanValue, isBooleanField, isSelectField, selectOptions } from './Utils.js';

// Template attributes that change the structure of the HTML for one content (spear#215):
//
//   <p cms-if="works_featured">...</p>       kept only when the field is on
//   <p cms-unless="works_featured">...</p>   kept only when the field is off
//   <li cms-option-loop="works_usage">{%= works_usage_#label %} ({%= works_usage_#value %})</li>
//                                             repeated for each selected option; inside, the
//                                             placeholders become `_#label_#<n>` / `_#value_#<n>`
//
// "On" is true for a boolean field, and "has a value" for any other field (not null, not
// an empty string, not an empty array), so `cms-if="works_brochure"` hides a missing file.
// An attribute that names no field of this content is left as it is: it may belong to a
// nested cms-loop, which is rendered later with its own prefix.
export const CONDITION_ATTRIBUTES = ['cms-if', 'cms-unless'] as const;
export const OPTION_LOOP_ATTRIBUTE = 'cms-option-loop';

const hasValue = (value: unknown): boolean => {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value !== '';
    if (Array.isArray(value)) return value.length > 0;
    return true;
};

const findField = (fields: FieldTypeAll[], prefix: string, name: string): FieldTypeAll | undefined =>
    fields.find(field => `${prefix}_${field.attributes.identifier}` === name);

const isOn = (field: FieldTypeAll): boolean =>
    isBooleanField(field) ? booleanValue(field.attributes.value) : hasValue(field.attributes.value);

// node-html-parser's removeAttribute rebuilds every other attribute from its own parse, which
// drops backslashes (`pattern="\d{3}"` becomes `pattern="d{3}"`) and splits names with a dot
// (`@click.outside` becomes `@click .outside`). Only the one attribute is cut out of the raw
// string here, so the others stay as they were written.
const ATTRIBUTE_PATTERN = /\s*([^\s"'>\/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;

export const removeAttributeAsWritten = (element: HTMLElement, name: string) => {
    const raw = element.rawAttrs;
    let rebuilt = '';
    let last = 0;
    for (const match of raw.matchAll(ATTRIBUTE_PATTERN)) {
        const start = match.index ?? 0;
        rebuilt += raw.slice(last, start);
        if (match[1].toLowerCase() !== name.toLowerCase()) rebuilt += match[0];
        last = start + match[0].length;
    }
    rebuilt += raw.slice(last);
    element.rawAttrs = rebuilt.replace(/^\s+/, '');
    // The parsed attributes are cached; drop them so they are read again from rawAttrs.
    const cached = element as unknown as { _attrs?: unknown; _rawAttrs?: unknown };
    delete cached._attrs;
    delete cached._rawAttrs;
};

const applyConditions = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) => {
    for (const attribute of CONDITION_ATTRIBUTES) {
        for (const element of root.querySelectorAll(`[${attribute}]`)) {
            const field = findField(fields, prefix, element.getAttribute(attribute) || '');
            if (!field) continue;

            const keep = attribute === 'cms-if' ? isOn(field) : !isOn(field);
            if (keep) removeAttributeAsWritten(element, attribute);
            else element.remove();
        }
    }
};

// Expands one element at a time and searches again, so a loop inside a loop (also one that was
// just repeated) is expanded too. `repeat` gets the name and returns how to repeat the element's
// HTML (without the attribute), or undefined when the name matches nothing of this content: then
// the element keeps its attribute for a nested cms-loop and is not looked at again.
type Repeat = (template: string) => string;

const expandEach = (root: HTMLElement, attribute: string, repeat: (name: string) => Repeat | undefined) => {
    const skipped = new Set<HTMLElement>();
    for (;;) {
        const element = root.querySelectorAll(`[${attribute}]`).find(candidate => !skipped.has(candidate));
        if (!element) return;

        const render = repeat(element.getAttribute(attribute) || '');
        if (!render) {
            skipped.add(element);
            continue;
        }
        removeAttributeAsWritten(element, attribute);
        element.replaceWith(parse(render(element.outerHTML)));
    }
};

const applyOptionLoops = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) =>
    expandEach(root, OPTION_LOOP_ATTRIBUTE, name => {
        const field = findField(fields, prefix, name);
        if (!field || !isSelectField(field)) return undefined;

        // Only numbered placeholders go into the HTML here. The values themselves are put in
        // by convertFromFieldsValueDefinitions, from the `_#label_#<n>` / `_#value_#<n>`
        // definitions of getFieldsValuesDefinitions, so they are escaped (and carry debug
        // info) exactly like every other field.
        const options = selectOptions(field.attributes.value);
        return template => options
            .map((_, index) => template
                .split(`{%= ${name}_#label %}`).join(`{%= ${name}_#label_#${index} %}`)
                .split(`{%= ${name}_#value %}`).join(`{%= ${name}_#value_#${index} %}`))
            .join('');
    });

/**
 * Applies cms-if / cms-unless / cms-option-loop for one content. The HTML is parsed only
 * when it uses one of them, so templates without them come back byte for byte.
 */
export function applyFieldStructure(html: string, fields: FieldTypeAll[], prefix: string): string {
    const used = [...CONDITION_ATTRIBUTES, OPTION_LOOP_ATTRIBUTE].some(attribute => html.includes(attribute));
    if (!used) return html;

    const root = parse(html);
    applyConditions(root, fields, prefix);
    applyOptionLoops(root, fields, prefix);
    return root.outerHTML;
}
