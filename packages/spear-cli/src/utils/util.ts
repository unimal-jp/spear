import { parse } from "node-html-parser"
import { AssetFile, Component, Element, State } from "../interfaces/MagicInterfaces"
import { DefaultSettings } from "../interfaces/SettingsInterfaces"
import { APIOption } from "@spearly/cms-js-core"

function componentsDeepCopy(components: Component[]): Component[] {
    const ret = [] as Component[]
    components.forEach(component => {
        ret.push({
            fname: component.fname,
            tagName: component.tagName,
            rawData: component.rawData,
            node: parse(component.node.outerHTML) as Element,
            props: JSON.parse(JSON.stringify(component.props)),
        })
    })
    return ret
}

export function bufferDeepCopy(buffer?: Buffer): Buffer {
    if (!buffer) return null
    const newBuffer = new Buffer(buffer.length)
    buffer.copy(newBuffer)
    return buffer
}

function assetsDeepCopy(assets: AssetFile[]): AssetFile[] {
    const ret = [] as AssetFile[]
    assets.forEach(assetFile => {
        ret.push({
            filePath: assetFile.filePath,
            rawData: bufferDeepCopy(assetFile.rawData),
        })
    })
    return ret
}

export function stateDeepCopy(state: State): State {
    return {
        pagesList: componentsDeepCopy(state.pagesList),
        componentsList: componentsDeepCopy(state.componentsList),
        body: parse(state.body.outerHTML) as Element,
        globalProps: JSON.parse(JSON.stringify(state.globalProps)),
        out: {
            assetsFiles: assetsDeepCopy(state.out.assetsFiles)
        },
        jsGenerator: state.jsGenerator,
    }
}

export function defaultSettingDeepCopy(config: DefaultSettings): DefaultSettings {
    return JSON.parse(JSON.stringify(config))
}

export function generateAPIOptionMap(node: Element): APIOption {
  const attrs = node.attributes
  const apiOptions = new Map<string, number | Date | string[] | string>()
  if (!attrs || Object.keys(attrs).length <= 0) return apiOptions

  for (const key in attrs) {
    if (!key.includes("cms-option-")) continue;

    const value = attrs[key]
    const cmsKey = key.replace("cms-option-", "")
    switch(cmsKey) {
      case "limit":
      case "offset":
        apiOptions.set(cmsKey, parseInt(value))
        node.removeAttribute(key)
        break
      case "rangeFrom":
      case "rangeTo":
        apiOptions.set(cmsKey, new Date(value))
        node.removeAttribute(key)
        break
      case "filterValue": 
      case "filter_value":
        apiOptions.set(cmsKey, [...value.split(",")])
        node.removeAttribute(key)
        break
      case "orders":
      case "filters":
        // For now, Spear doesn't support multiple specify.
        break
      default:
        apiOptions.set(cmsKey, value)
        node.removeAttribute(key)
        break
    }
    if (key.startsWith("cms-option-order_by_")) {
      const cmsKey = key.replace("cms-option-", "");
      apiOptions.set(cmsKey, value);
    }
  }
  return apiOptions
}

// Attributes that @spearly/cms-js-core (1.1.0 and later) evaluates for each content, on the
// element itself too, so they are not removed here (spear#215, #216).
export const KEPT_CMS_ATTRIBUTES = ["cms-if", "cms-unless", "cms-option-loop", "cms-group-loop"]

export function removeCMSAttributes(node: Element) {
  for (const key in node.attributes) {
    if (key.startsWith("cms-") && !KEPT_CMS_ATTRIBUTES.includes(key)) {
      node.removeAttribute(key)
    }
  }
}

export function isParseTarget(ext: string) {
  return [".html", ".htm", ".spear"].includes(ext)
}

export function needSASSBuild(ext: string) {
  return [".scss"].includes(ext)
}

export function isSamePath(path1: string, path2: string) {
  // Drop first two slash and last slash.
  // E.g., //home/hoobar/ -> /home/hoobar
  const normalizedPath1 = path1.replace(/^\/\//, "/").replace(/\/$/, "");
  const normalizedPath2 = path2.replace(/^\/\//, "/").replace(/\/$/, "");
  return normalizedPath1 === normalizedPath2;
}

export function includeComponentsDir(componentsDir: string[], path: string) {
  return componentsDir.some((dir) => {
    return isSamePath(dir, path);
  });
}