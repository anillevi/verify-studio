"use client";

/**
 * Attribute Function Playground: write Verify's attribute functions (CEL with IBM
 * extensions), see what the tenant would store, and check the answer on the tenant's
 * own preview. Live tenants: pure expressions only, nothing stored, every attempt audited.
 */
import { FunctionSquare } from "lucide-react";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { AttrFnContext, useAttrFnState } from "@/components/attrfn/use-attrfn-state";
import { AttrFnEditor, AttrFnResults } from "@/components/attrfn/attrfn-editor";
import { AttrFnCatalog, AttrFnExercises, AttrFnRecipes } from "@/components/attrfn/attrfn-learn";

export function AttributeFunctionPlayground() {
  const state = useAttrFnState();
  return (
    <AttrFnContext.Provider value={state}>
      <div className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <FunctionSquare className="h-4 w-4" /> Directory · Attributes
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Attribute Function Playground</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Write the one-line expressions Verify uses to compute attributes and SSO claims. The offline engine answers as you type; Run sends it to the
            tenant&apos;s own preview, which stores nothing.
          </p>
        </div>
        <GuidedCallout title="How attribute functions work">
          The language is CEL with IBM&apos;s extensions <ConceptPopover term="attrfn_language" />. <code>user</code> is the SCIM user and{" "}
          <code>idsuser</code> holds identity-source values <ConceptPopover term="attrfn_idsuser" />. Fields that aren&apos;t set are missing, so guard them
          with <code>has()</code> <ConceptPopover term="attrfn_has" />. Types are strict <ConceptPopover term="attrfn_types" />, and the datatype decides how the
          result is stored. Loop with <code>filter</code> and <code>map</code> <ConceptPopover term="attrfn_macros" />.
        </GuidedCallout>
        <AttrFnEditor />
        <AttrFnResults />
        <AttrFnRecipes />
        <AttrFnExercises />
        <AttrFnCatalog />
      </div>
    </AttrFnContext.Provider>
  );
}
