export interface DecompilationResult {
  code: string;
  hash: string;
  engineVersion: string;
  lines: number;
  symbols: { name: string; line: number }[];
  diagnostics: { line: number; message: string }[];
  experimental: true;
  sdk?: SdkView;
}
export interface SdkReport { code: string | null; complete: boolean; functions: {name:string;recovered:boolean;reason:string|null}[];error?:string }
export interface SdkView extends SdkReport { symbols:{name:string;line:number}[];lines:number }
export function analyseViews(views:{code:string;sdk:SdkReport},hash:string,version:string):DecompilationResult;
export function analyseCode(
  code: string,
  hash: string,
  engineVersion: string,
): DecompilationResult;
export function validateResult(
  value: unknown,
  hash: string,
  version: string,
): value is DecompilationResult;
export function runEngine(
  engine: Uint8Array,
  input: Uint8Array,
  onProgress?: (event: {
    stage: number;
    completed: number;
    total: number;
  }) => void,
): Promise<string>;
export function runEngineViews(engine:Uint8Array,input:Uint8Array,onProgress?:(event:{stage:number;completed:number;total:number})=>void):Promise<{code:string;sdk:SdkReport}>;
