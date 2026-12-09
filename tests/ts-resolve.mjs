// Lets Node's test runner load lib/coach/*.ts, whose imports are written without ".ts"
// (the Next.js style). Used with: node --import ./tests/ts-resolve.mjs --test ...
import { registerHooks } from "node:module"

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
      throw err
    }
  },
})
