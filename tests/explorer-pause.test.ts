import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useExplorerQuery } from "../src/hooks/use-explorer-query";
import { useExplorerPaused } from "../src/components/explorer/stellar-provider";
import { ExplorerPauseContext } from "../src/hooks/explorer-pause-context";

// Characterization of the cold-render path: the reported failure was in an
// already-loaded development module, while a fresh render currently succeeds.
test("explorer queries can call the pause hook during initial rendering",()=>{
  function QueryProbe(){
    const paused=useExplorerPaused();
    const result=useExplorerQuery("probe",async()=>"loaded");
    return createElement("output",null,`${paused}:${result.loading}`);
  }
  assert.equal(renderToStaticMarkup(createElement(QueryProbe)),"<output>false:true</output>");
});

test("pause readers share the provider context without depending on live network initialization",()=>{
  function QueryProbe(){
    const paused=useExplorerPaused();
    const result=useExplorerQuery("probe",async()=>"loaded");
    return createElement("output",null,`${paused}:${result.loading}`);
  }
  for(const paused of [true,false]){
    assert.equal(
      renderToStaticMarkup(createElement(ExplorerPauseContext.Provider,{value:paused},createElement(QueryProbe))),
      `<output>${paused}:true</output>`,
    );
  }
});
