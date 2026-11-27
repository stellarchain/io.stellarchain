import test from "node:test";
import assert from "node:assert/strict";
import { isValidElement } from "react";
import { loadHighlighter } from "../src/lib/highlighter";

function luminance(hex:string){
  const channels=hex.replace("#","").match(/../g)!.map(c=>parseInt(c,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
}
test("Rust syntax remains readable on the light selected-line surface",async()=>{
  const highlighter=await loadHighlighter("rust");assert.ok(highlighter);
  const result=highlighter.highlight('pub fn sample(env: Env, amount: u32) -> Result<u32, Error> { Ok(amount + 1) }');
  const background=luminance("#f2f0ec");let checked=0;
  for(const line of result.lines)for(const token of line){
    assert.ok(isValidElement(token));
    const props=token.props as {children:string;style:Record<string,string>};if(!props.children.trim())continue;
    const color=props.style["--shiki-light"];assert.match(color,/^#[a-f0-9]{6}$/i);
    const foreground=luminance(color);const ratio=(Math.max(background,foreground)+0.05)/(Math.min(background,foreground)+0.05);
    assert.ok(ratio>=4.5,`${props.children}: ${color} is ${ratio.toFixed(2)}:1 on the selected line`);checked++;
  }
  assert.ok(checked>10,"Check real tokens, including keywords, types and values");
});
