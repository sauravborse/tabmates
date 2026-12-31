import fs from 'node:fs'
fs.mkdirSync('dist/server',{recursive:true})
fs.writeFileSync('dist/server/index.js',fs.readFileSync('worker.mjs','utf8')+'\nconst html='+JSON.stringify(fs.readFileSync('index.html','utf8')))
