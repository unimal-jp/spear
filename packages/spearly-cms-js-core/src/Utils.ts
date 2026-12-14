import { FieldTypeAll, FieldTypeCalendar, FieldTypeContentType, FieldTypeImage, FieldTypeMap, FieldTypeNumber, FieldTypeRichText, FieldTypeTags, FieldTypeText, GetParams } from "@spearly/sdk-js";
import { APIOption } from "./Generator";


const isTextType = (fieldType: FieldTypeAll): fieldType is FieldTypeText => {
    return fieldType.attributes.inputType === 'text'
}
const isNumberType = (fieldType: FieldTypeAll): fieldType is FieldTypeNumber => {
    return fieldType.attributes.inputType === 'number'
}
const isRichTextType = (fieldType: FieldTypeAll): fieldType is FieldTypeRichText => {
    return fieldType.attributes.inputType === 'rich_text'
}
const isImageType = (fieldType: FieldTypeAll): fieldType is FieldTypeImage => {
    return fieldType.attributes.inputType === 'image'
}
const isCalendarType = (fieldType: FieldTypeAll): fieldType is FieldTypeCalendar => {
    return fieldType.attributes.inputType === 'calendar'
}
const isMapType = (fieldType: FieldTypeAll): fieldType is FieldTypeMap => {
    return fieldType.attributes.inputType === 'map'
}
const isTagType = (fieldType: FieldTypeAll): fieldType is FieldTypeTags => {
    return fieldType.attributes.inputType === 'tags'
}
const isContentType = (fieldType: FieldTypeAll): fieldType is FieldTypeContentType => {
    return fieldType.attributes.inputType === 'content_type'
}

// Field types added for the WordPress migration pack (spear#215). @spearly/sdk-js does not
// know them yet, so they are read from `inputType` and their value is checked here.
//   boolean: true / false
//   select:  always an array; each item is the option value, or { value, label }
//   file:    { url, name, size, mime } (null when no file)
export type SelectOption = { value: string; label: string };
export type FileValue = { url: string; name: string; size: number; mime: string };

export const isBooleanField = (field: FieldTypeAll): boolean => (field.attributes.inputType as string) === 'boolean'
export const isSelectField = (field: FieldTypeAll): boolean => (field.attributes.inputType as string) === 'select'
export const isFileField = (field: FieldTypeAll): boolean => (field.attributes.inputType as string) === 'file'

export const booleanValue = (value: unknown): boolean => value === true || value === 'true'

export const selectOptions = (value: unknown): SelectOption[] => {
    if (!Array.isArray(value)) return []
    return value.flatMap((item) => {
        if (typeof item === 'string' || typeof item === 'number') return [{ value: String(item), label: String(item) }]
        if (item && typeof item === 'object' && 'value' in item) {
            const option = item as { value: unknown; label?: unknown }
            const optionValue = String(option.value)
            return [{ value: optionValue, label: option.label === undefined || option.label === null ? optionValue : String(option.label) }]
        }
        return []
    })
}

export const fileValue = (value: unknown): FileValue | null => {
    if (!value || typeof value !== 'object' || typeof (value as FileValue).url !== 'string') return null
    const file = value as Partial<FileValue>
    return { url: file.url as string, name: file.name ?? '', size: Number(file.size) || 0, mime: file.mime ?? '' }
}

// 1 KB = 1024 bytes, one decimal from KB up: 512 B, 1.5 KB, 20.0 MB.
export const humanFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB']
    let size = bytes / 1024
    let unit = 0
    // Compare the rounded size, so 1048575 B is "1.0 MB" and not "1024.0 KB".
    while (Number(size.toFixed(1)) >= 1024 && unit < units.length - 1) {
        size /= 1024
        unit++
    }
    return `${size.toFixed(1)} ${units[unit]}`
}

export const isGroupField = (field: FieldTypeAll): boolean => (field.attributes.inputType as string) === 'group'

// A group (spear#216) holds child values in the shape of the single types: an object without
// repeats, an array of those with repeats (cms-api #3032). The delivery also carries the child
// definitions, `group_fields: [{ identifier, input_type }]` (`groupFields` / `inputType` after
// @spearly/sdk-js camelizes the keys). The SDK camelizes the keys of the value too, so a child
// `first_name` arrives as `firstName`: with groupFields its value is looked up by both spellings
// and it keeps its own identifier. Without groupFields (an older delivery) the value keys are used
// as they arrive and the type is read from the value.
// Child names: `<prefix>_<group>_#<child>`, and inside a repeat `<prefix>_<group>_#item<n>_#<child>`
// (cms-group-loop rewrites the template's `<prefix>_<group>_#` to that, see Structure.ts).
export const groupChildName = (base: string, child: string, index?: number): string =>
    index === undefined ? `${base}_#${child}` : `${base}_#item${index}_#${child}`

export type GroupChild = { identifier: string; inputType?: string; value: unknown }

export const groupItems = (value: unknown): { repeatable: boolean; items: Record<string, unknown>[] } => {
    if (Array.isArray(value)) return { repeatable: true, items: value.filter(item => item && typeof item === 'object') }
    if (value && typeof value === 'object') return { repeatable: false, items: [value as Record<string, unknown>] }
    return { repeatable: false, items: [] }
}

const snakeToCamel = (str: string): string => str.replace(/_./g, match => match.charAt(1).toUpperCase())

const groupDefinitions = (field: FieldTypeAll): { identifier: string; inputType: string }[] | undefined => {
    const attributes = field.attributes as unknown as { groupFields?: unknown; group_fields?: unknown }
    const definitions = attributes.groupFields ?? attributes.group_fields
    if (!Array.isArray(definitions)) return undefined
    return definitions
        .filter(definition => definition && typeof definition.identifier === 'string')
        .map(definition => ({ identifier: definition.identifier, inputType: String(definition.inputType ?? definition.input_type ?? '') }))
}

export const groupChildren = (field: FieldTypeAll, item: Record<string, unknown>): GroupChild[] => {
    const definitions = groupDefinitions(field)
    if (!definitions) return Object.entries(item).map(([identifier, value]) => ({ identifier, value }))

    return definitions.map(({ identifier, inputType }) => {
        const camel = snakeToCamel(identifier)
        const value = camel in item ? item[camel] : item[identifier]
        return { identifier, inputType, value }
    })
}

// The kind of a value whose field type is not delivered (a group child), read from its shape.
export type ValueKind = 'boolean' | 'select' | 'file' | 'other'

export const kindOfValue = (value: unknown): ValueKind => {
    if (typeof value === 'boolean') return 'boolean'
    if (Array.isArray(value)) return 'select'
    if (fileValue(value)) return 'file'
    return 'other'
}

const selectDefinitions = (base: string, value: unknown, fieldId: string): ReplaceDefinition[] => {
    const options = selectOptions(value)
    return [
        { definitionString: `{%= ${base} %}`, fieldValue: getEscapedString(options.map(option => option.label).join(', ')), debugInfo: { fieldId } },
        { definitionString: `{%= ${base}_#value %}`, fieldValue: getEscapedString(options.map(option => option.value).join(',')), debugInfo: { fieldId } },
        // One pair per option for cms-option-loop, which numbers its placeholders (Structure.ts).
        ...options.flatMap((option, index) => [
            { definitionString: `{%= ${base}_#label_#${index} %}`, fieldValue: getEscapedString(option.label), debugInfo: { fieldId } },
            { definitionString: `{%= ${base}_#value_#${index} %}`, fieldValue: getEscapedString(option.value), debugInfo: { fieldId } },
        ]),
    ]
}

const fileDefinitions = (base: string, value: unknown, fieldId: string): ReplaceDefinition[] => {
    const file = fileValue(value)
    if (!file) return []
    const definitions: [string, string][] = [
        ["", file.url], // URL does not need escaping, like image.
        ["_#url", file.url],
        ["_#name", getEscapedString(file.name)],
        ["_#size", humanFileSize(file.size)],
        ["_#mime", getEscapedString(file.mime)],
    ]
    return definitions.map(([suffix, fieldValue]) => ({ definitionString: `{%= ${base}${suffix} %}`, fieldValue, debugInfo: { fieldId } }))
}

// A group child, rendered like the single type named by group_fields. Without a type (an
// older delivery) it is read from the value, and a string is escaped like a text field.
const childDefinitions = (base: string, child: GroupChild, fieldId: string, dateFormatter: Function): ReplaceDefinition[] => {
    const { inputType, value } = child
    const one = (fieldValue: string): ReplaceDefinition[] => [{ definitionString: `{%= ${base} %}`, fieldValue, debugInfo: { fieldId } }]
    // A boolean child without a value is off, like a boolean field.
    if (inputType === 'boolean' && (value === null || value === undefined)) return one('false')
    if (value === null || value === undefined) return []

    switch (inputType || kindOfValue(value)) {
        case 'boolean': return one(booleanValue(value) ? 'true' : 'false')
        case 'select': return selectDefinitions(base, value, fieldId)
        case 'file': return fileDefinitions(base, value, fieldId)
        case 'rich_text': return one(getEscapedStringRichText(String(value)))
        case 'image': return one(String(value)) // URL does not need escaping, like image.
        case 'calendar': {
            // Like a calendar field: an invalid date or a formatter that throws gives "[Fail to convert time]".
            const format = (dateOnly: boolean): string => {
                const date = new Date(value as string)
                if (isNaN(date.getTime())) return "[Fail to convert time]" + String(value)
                try {
                    return dateOnly ? dateFormatter(date, true) : dateFormatter(date)
                } catch (e) {
                    return "[Fail to convert time]" + String(value)
                }
            }
            return [
                ...one(format(false)),
                { definitionString: `{%= ${base}_#date_only %}`, fieldValue: format(true), debugInfo: { fieldId } },
            ]
        }
    }
    if (typeof value === 'number') return one(value.toString())
    if (typeof value !== 'string') return []
    return one(getEscapedString(value))
}

const newTypeDefinitions = (field: FieldTypeAll, prefix: string, dateFormatter: Function): ReplaceDefinition[] => {
    const fieldId = field.attributes.identifier
    const base = `${prefix}_${fieldId}`
    const value = field.attributes.value as unknown

    if (isBooleanField(field)) return [{ definitionString: `{%= ${base} %}`, fieldValue: booleanValue(value) ? 'true' : 'false', debugInfo: { fieldId } }]
    if (isSelectField(field)) return selectDefinitions(base, value, fieldId)
    if (isFileField(field)) return fileDefinitions(base, value, fieldId)

    const { repeatable, items } = groupItems(value)
    return items.flatMap((item, index) =>
        groupChildren(field, item).flatMap(child =>
            childDefinitions(groupChildName(base, child.identifier, repeatable ? index : undefined), child, fieldId, dateFormatter)))
}

export declare type ReplaceDefinition = {
    definitionString: string;
    fieldValue: string;
    debugInfo?: {
      fieldId: string;
    };
};

export default function getFieldsValuesDefinitions(
    fields: FieldTypeAll[], 
    prefix = "",
    depth = 0,
    disableContentType = false,
    dateFormatter: Function,
): ReplaceDefinition[] {
    if (depth >= 3) {
      return [];
    }
    const replaceDefinitions = Array<ReplaceDefinition>();
    fields.forEach(field => {
      // A boolean without a value (e.g. a field added after the content was saved) is off,
      // as cms-unless already treats it.
      if (field.attributes.value === null && !isBooleanField(field)) return
      let key = field.attributes.identifier;
      if (isTextType(field)) {
        replaceDefinitions.push({
          definitionString: "{%= " + prefix + "_" + key + " %}",
          fieldValue: getEscapedString(field.attributes.value),
          debugInfo: {
            fieldId: field.attributes.identifier
          }
        });
      } else if (isNumberType(field)) {
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: field.attributes.value.toString(),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
      } else if (isRichTextType(field)) {
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: getEscapedStringRichText(field.attributes.value),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
      } else if (isImageType(field)) {
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            // URL deson't need to escape.
            // E.g., https://foobar.com/img.png&id=日本語, this "&" should not be escaped.
            fieldValue: field.attributes.value,
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
      } else if (isCalendarType(field)) {
        try {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: dateFormatter(new Date(field.attributes.value)),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })

          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#date_only %}",
            fieldValue: dateFormatter(new Date(field.attributes.value), true),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })
        } catch(e) {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: "[Fail to convert time]" + field.attributes.value.toString(),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })

          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#date_only %}",
            fieldValue: "[Fail to convert time]" + field.attributes.value.toString(),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })
          return
        }
      } else if (isTagType(field)) {
        // TODO: タグの取り扱いを今後変更する必要がある
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: getEscapedString(field.attributes.value.join(',')),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
      } else if (isMapType(field)) {
        const value = field.attributes.value
        if (value.address) {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#address %}",
            fieldValue: encodeURIComponent(getEscapedString(value.address)),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          });
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#address_decoded %}",
            fieldValue: getEscapedString(value.address),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          });
        }
        if (value.latitude) {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#latitude %}",
            fieldValue: value.latitude.toString(),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          });
        }
        if (value.longitude) {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#longitude %}",
            fieldValue: value.longitude.toString(),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          });
        }
      } else if (isBooleanField(field) || isSelectField(field) || isFileField(field) || isGroupField(field)) {
        Array.prototype.push.apply(replaceDefinitions, newTypeDefinitions(field, prefix, dateFormatter))
      } else if (isContentType(field)) {
        if (disableContentType) return
        try {
          // At the moment, content type is supporting only one content.
          // This reference is old style. So we can drop it.
          // @ts-ignore
          const fields = field.attributes.value.data[0].attributes.fields.data as FieldTypeAll[];
          const definition = getFieldsValuesDefinitions(
            fields,
            `${prefix}_${key}`,
            ++depth,
            disableContentType,
            dateFormatter
          );
          Array.prototype.push.apply(replaceDefinitions, definition);
        } catch(e) {
            console.log('Spearly found the non value of reference type', e)
            return
        }
      }
    });

    return replaceDefinitions;
}

export const getEscapedString = (str: string): string => {
    if (str) {
        return str.replace(/[\\$'"]/g, "\\$&")
        .split("\n").join("\\n")
        .split("\r").join("\\r")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
    }
    return ""
}
  
const getEscapedStringRichText = (str: string): string => {
    if (str) {
        return str.replace(/[\\$'"]/g, "\\$&")
        .split("\\\"").join("\"")
        .split("\n").join("\\n")
        .split("\r").join("\\r")
    }
    return ""
}

export function getCustomDateString(suffix: string, date: Date): string {
    let numberFormat =
        new Intl.NumberFormat('en-US',
                              { minimumIntegerDigits:2, useGrouping:false });

    return suffix
      .split('YYYY').join(date.getFullYear().toString())
      .split('MM').join(numberFormat.format(date.getMonth() + 1))
      .split('DD').join(numberFormat.format(date.getDate()))
      .split('hh').join(numberFormat.format(date.getHours()))
      .split('mm').join(numberFormat.format(date.getMinutes()))
      .split('ss').join(numberFormat.format(date.getSeconds()));
}

export function generateGetParamsFromAPIOptions(apiOptions: APIOption): GetParams {
  const params: GetParams = {}
  apiOptions.forEach((v, k) => {
    params[k] = v
  })
  return params
}
