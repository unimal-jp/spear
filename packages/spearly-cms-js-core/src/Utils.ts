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
      } else if (isBooleanField(field)) {
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: booleanValue(field.attributes.value) ? 'true' : 'false',
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
      } else if (isSelectField(field)) {
        const options = selectOptions(field.attributes.value)
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + " %}",
            fieldValue: getEscapedString(options.map(option => option.label).join(', ')),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
        replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#value %}",
            fieldValue: getEscapedString(options.map(option => option.value).join(',')),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
        })
        // One pair per option for cms-option-loop, which numbers its placeholders (Structure.ts).
        options.forEach((option, index) => {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#label_#" + index + " %}",
            fieldValue: getEscapedString(option.label),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + "_#value_#" + index + " %}",
            fieldValue: getEscapedString(option.value),
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })
        })
      } else if (isFileField(field)) {
        const file = fileValue(field.attributes.value)
        if (!file) return
        const definitions: [string, string][] = [
          ["", file.url], // URL does not need escaping, like image.
          ["_#url", file.url],
          ["_#name", getEscapedString(file.name)],
          ["_#size", humanFileSize(file.size)],
          ["_#mime", getEscapedString(file.mime)],
        ]
        definitions.forEach(([suffix, value]) => {
          replaceDefinitions.push({
            definitionString: "{%= " + prefix + "_" + key + suffix + " %}",
            fieldValue: value,
            debugInfo: {
              fieldId: field.attributes.identifier
            }
          })
        })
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
