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

const applyConditions = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) => {
    for (const attribute of CONDITION_ATTRIBUTES) {
        for (const element of root.querySelectorAll(`[${attribute}]`)) {
            const field = findField(fields, prefix, element.getAttribute(attribute) || '');
            if (!field) continue;

            const keep = attribute === 'cms-if' ? isOn(field) : !isOn(field);
            if (keep) element.removeAttribute(attribute);
            else element.remove();
        }
    }
};

const applyOptionLoops = (root: HTMLElement, fields: FieldTypeAll[], prefix: string) => {
    for (const element of root.querySelectorAll(`[${OPTION_LOOP_ATTRIBUTE}]`)) {
        const name = element.getAttribute(OPTION_LOOP_ATTRIBUTE) || '';
        const field = findField(fields, prefix, name);
        if (!field || !isSelectField(field)) continue;

        element.removeAttribute(OPTION_LOOP_ATTRIBUTE);
        const template = element.outerHTML;
        // Only numbered placeholders go into the HTML here. The values themselves are put in
        // by convertFromFieldsValueDefinitions, from the `_#label_#<n>` / `_#value_#<n>`
        // definitions of getFieldsValuesDefinitions, so they are escaped (and carry debug
        // info) exactly like every other field.
        const repeated = selectOptions(field.attributes.value)
            .map((_, index) => template
                .split(`{%= ${name}_#label %}`).join(`{%= ${name}_#label_#${index} %}`)
                .split(`{%= ${name}_#value %}`).join(`{%= ${name}_#value_#${index} %}`))
            .join('');
        element.replaceWith(parse(repeated));
    }
};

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
