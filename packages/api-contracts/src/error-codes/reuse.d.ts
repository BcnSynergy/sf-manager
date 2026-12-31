// Codes that belong to another union. Unlike Extract, which turns an unknown
// code into `never` without a word, this fails to compile.
export type Reuse<All extends string, Code extends All> = Code;
