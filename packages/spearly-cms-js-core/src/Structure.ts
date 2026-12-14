import { HTMLElement, parse } from 'node-html-parser';
import type { FieldTypeAll } from '@spearly/sdk-js';
import {
    booleanValue, groupChildName, groupChildren, groupItems, isBooleanField, isGroupField, isSelectField, kindOfValue, selectOptions,
} from './Utils.js';
import type { GroupChild, ValueKind } from './Utils.js';

// Template attributes that change the structure of the HTML for one content (spear#215, #216):
//
//   <p cms-if="works_featured">...</p>       kept only when the field is on
//   <p cms-unless="works_featured">...</p>   kept only when the field is off
//   <li cms-option-loop="works_usage">{%= works_usage_#label %} ({%= works_usage_#value %})</li>
//                                             repeated for each selected option; inside, the
//                                             placeholders become `_#label_#<n>` / `_#value_#<n>`
//   <li cms-group-loop="works_steps">{%= works_steps_#title %}</li>
//                                             repeated for each item of a repeating group; inside,
//                                             `works_steps_#` becomes `works_steps_#item<n>_#`;
//                                             a group without repeats renders once (none when empty)
//
// Group children are named `works_info_#address` (no repeats), so cms-if / cms-option-loop
// work on them too, also inside cms-group-loop. Their types come from group_fields (Utils.ts).
//
// "On" is true for a boolean, and "has a value" for anything else (not null, not an empty
// string, not an empty array), so `cms-if="works_brochure"` hides a missing file. A name that
// matches nothing of this content is left as it is: it may belong to a nested cms-loop, which
// is rendered later with its own prefix.
export const CONDITION_ATTRIBUTES = ['cms-if', 'cms-unless'] as const;
export const OPTION_LOOP_ATTRIBUTE = 'cms-option-loop';
export const GROUP_LOOP_ATTRIBUTE = 'cms-group-loop';

type Resolved = { kind: ValueKind; value: unknown };

const hasValue = (value: unknown): boolean => {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value !== '';
    if (Array.isArray(value)) return value.length > 0;
    return true;
};

const fieldKind = (field: FieldTypeAll): ValueKind => {
    if (isBooleanField(field)) return 'boolean';
    if (isSelectField(field)) return 'select';
    return 'other';
};

// Every name this content answers to: its fields, and the children of its groups.
const resolveName = (fields: FieldTypeAll[], prefix: string, name: string): Resolved | undefined => {
    for (const field of fields) {
        const base = `${prefix}_${field.attributes.identifier}`;
        if (base === name) return { kind: fieldKind(field), value: field.attributes.value };
        if (!isGroupField(field) || !name.startsWith(`${base}_#`)) continue;

        const { repeatable, items } = groupItems(field.attributes.value);
        for (const [index, item] of items.entries()) {
            for (const child of groupChildren(field, item)) {
                if (groupChildName(base, child.identifier, repeatable ? index : undefined) === name) return { kind: childKind(child), value: child.value };
            }
        }
    }
    return undefined;
};

// The type from group_fields, or (older deliveries) the shape of the value.
const childKind = ({ inputType, value }: GroupChild): ValueKind => {
    if (inputType === 'boolean' || inputType === 'select' || inputType === 'file') return inputType;
    if (inputType) return 'other';
    return kindOfValue(value);
};

const isOn = ({ kind, value }: Resolved): boolean => (kind === 'boolean' ? booleanValue(value) : hasValue(value));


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
            const resolved = resolveName(fields, prefix, element.getAttribute(attribute) || '');
            if (!resolved) continue;

            const keep = attribute === 'cms-if' ? isOn(resolved) : !isOn(resolved);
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

const applyGroupLoops = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) =>
    expandEach(root, GROUP_LOOP_ATTRIBUTE, name => {
        const field = fields.find(f => `${prefix}_${f.attributes.identifier}` === name);
        if (!field || !isGroupField(field)) return undefined;

        const { repeatable, items } = groupItems(field.attributes.value);
        // A group without repeats renders once (its children keep their plain names), or not at all when empty.
        return template => repeatable
            ? items.map((_, index) => template.split(`${name}_#`).join(`${name}_#item${index}_#`)).join('')
            : items.map(() => template).join('');
    });

const applyOptionLoops = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) =>
    expandEach(root, OPTION_LOOP_ATTRIBUTE, name => {
        const resolved = resolveName(fields, prefix, name);
        if (!resolved || resolved.kind !== 'select') return undefined;

        // Only numbered placeholders go into the HTML here. The values themselves are put in
        // by convertFromFieldsValueDefinitions, from the `_#label_#<n>` / `_#value_#<n>`
        // definitions of getFieldsValuesDefinitions, so they are escaped (and carry debug
        // info) exactly like every other field.
        const options = selectOptions(resolved.value);
        return template => options
            .map((_, index) => template
                .split(`{%= ${name}_#label %}`).join(`{%= ${name}_#label_#${index} %}`)
                .split(`{%= ${name}_#value %}`).join(`{%= ${name}_#value_#${index} %}`))
            .join('');
    });

/**
 * Applies cms-group-loop, then cms-if / cms-unless, then cms-option-loop for one content. The
 * HTML is parsed only when it uses one of them, so templates without them come back byte for byte.
 */
export function applyFieldStructure(html: string, fields: FieldTypeAll[], prefix: string): string {
    const used = [...CONDITION_ATTRIBUTES, OPTION_LOOP_ATTRIBUTE, GROUP_LOOP_ATTRIBUTE].some(attribute => html.includes(attribute));
    if (!used) return html;

    const root = parse(html);
    applyGroupLoops(root, fields, prefix);
    applyConditions(root, fields, prefix);
    applyOptionLoops(root, fields, prefix);
    return root.outerHTML;
}
