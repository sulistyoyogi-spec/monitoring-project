const assert=require('node:assert/strict'),fs=require('fs'),Module=require('module'),path=require('path'),ts=require('typescript');
const file=path.resolve('app/component-shortages.ts'),m=new Module(file,module);m.filename=file;m.paths=module.paths;m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file);const summarize=m.exports.componentShortages;
const row=(bomCode,componentStatus)=>({payload:{bomCode,componentStatus}});
assert.deepEqual(summarize([row('26.001A','kurang MCCB'),row('26.001A',' kurang  MCCB '),row('26.001A','kurang relay'),row('26.002A','lengkap'),row('26.003A','')]),[{bom:'26.001A',details:['kurang MCCB','kurang relay']}]);
assert.deepEqual(summarize([row('26.0670A & 26.0664A','26.0670A : sisa komponen AXLE, 26.0813A : lengkap, 26.0664A : sisa AHF')]),[{bom:'26.0670A',details:['sisa komponen AXLE']},{bom:'26.0664A',details:['sisa AHF']}]);
assert.deepEqual(summarize([row('26.0671A','lengkap kecuali SBO'),row('26.0710A','26.0710A : belum ada PR')]),[{bom:'26.0671A',details:['lengkap kecuali SBO']},{bom:'26.0710A',details:['belum ada PR']}]);
assert.deepEqual(summarize([row('26.0786A & 26.0554A','26.0786A : lengkap, 26.0554A : lengkap'),row('26.0060A,B,C','A ( lengkap ), B ( lengkap ), C ( lengkap )')]),[]);
assert.deepEqual(summarize([row('', 'kurang relay')]),[{bom:'BOM tidak tersedia',details:['kurang relay']}]);assert.deepEqual(summarize([row('26.0444A, B, C','A ( kurang MCCB (2 pcs) ), B ( lengkap ), C ( belum PO )')]),[{bom:'26.0444A',details:['kurang MCCB (2 pcs)']},{bom:'26.0444C',details:['belum PO']}]);console.log('Component shortage tests passed');

