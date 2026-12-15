var fs = require('fs');
var glob = require('glob');
var gulp = require("gulp");
var shelljs = global.shelljs = global.shelljs || require('shelljs');

/**
 * Helpers used by generate-stackblitz
 */
function imagePathChange(file) {
  var assetsRegex = /(['"(])(?:\.|~)?\/?(assets|source)\/([^'")]+)/g;
  if (file && file.length) {
    file = file.replace(assetsRegex, function (match, quote, folder, restPath) {
      return quote + './../../assets/' + restPath;
    });
  }
  return file;
}

function getStringWithOutDescription(code, descRegex) {
  var lines = code.split('\n');
  var desStartLine = null;
  var desEndLine = null;
  var desInsideDivCnt = 0;
  for (var i = 0; i < lines.length; i++) {
    var curLine = lines[i];
    if (desStartLine !== null) {
      if (/<div/.test(curLine)) {
        desInsideDivCnt = desInsideDivCnt + 1;
      }
      if (desInsideDivCnt && /<\/div>/.test(curLine)) {
        desInsideDivCnt = desInsideDivCnt - 1;
      } else if (!desEndLine && /<\/div>/.test(curLine)) {
        desEndLine = i + 1;
      }
    }
    if (descRegex.test(curLine)) {
      desStartLine = i;
    }
  }
  if (desEndLine && (desStartLine !== null)) {
    lines.splice(desStartLine, desEndLine - desStartLine);
  }
  return lines.join('\n');
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

/**
 * Copies src/app/<control>/*.html and *.component.ts to src/source/<control>/
 */
gulp.task('copy-source', function (done) {
  var files = glob.sync('./src/app/*/**/*.{html,component.ts}', {
    silent: true,
    ignore: ['./src/app/common/**', './src/app/images/**']
  });
  var count = 0;
  files.forEach(function (file) {
    file = toPosix(file);
    var target = file.replace('./src/app/', './src/source/');
    shelljs.mkdir('-p', target.substring(0, target.lastIndexOf('/')));
    shelljs.cp('-f', file, target);
    count++;
  });
  console.log('copy-source: copied ' + count + ' file(s) to src/source');
  done();
});

/**
 * Generates src/source/<control>/<sample>-stackb.json (read by sb.component.ts)
 */
gulp.task('generate-stackblitz', function (done) {
  var selectorRegex = /selector(| ):[^,]+,/g;
  var classnameRegex = /export class[^{]+/;
  var cssregex = /styleUrls(| ):(| )\[(.*)\]/g;
  var htmlregex = /templateUrl(| ):(| )'(.*)'/g;
  var ConstSourceFilesRegex = /sourceFiles.files(| )=(| )\[(.*)\](| );/g;
  var ImportDataRegex = /from\s{1,3}'(| )\.\/(.*)'|require\s{0,1}\('(| )\.\/(.*)'\)/g;
  var imgRegex = /(['"])(\.|~)\/(assets)\//g;
  var assetsCdn = '$1https://ej2.syncfusion.com/angular/demos/assets/';
  var packageRegex = /@syncfusion\/ej2[\w-]*/g;

  var ngVersion = '21.0.1';
  try {
    var pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
    var declared = (pkg.dependencies || {})['@angular/core'];
    if (declared) {
      // StackBlitz angular-cli template is validated on 21.0.1 only; do not follow package.json
      void declared;
    }
  } catch (e) {
    console.warn('generate-stackblitz: could not read Angular version, using ' + ngVersion);
  }

  var stackHtml = '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8">\n' +
    '    <title>Window</title>\n    <base href="/">\n' +
    '    <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '    <link rel="icon" type="image/x-icon" href="favicon.ico">\n' +
    '    <link href="https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/css/bootstrap.min.css" rel="stylesheet" >\n' +
    '    <link href="https://cdn.syncfusion.com/ej2/35.2.12/tailwind3.css" rel="stylesheet"/>\n' +
    '  </head>\n  <body>\n    <app-root></app-root>\n  </body>\n</html>';

  var templatePath = './src/app/common/stakblz-template/angular.json';
  if (!fs.existsSync(templatePath)) {
    return done(new Error('generate-stackblitz: missing ' + templatePath));
  }
  var angularJson = fs.readFileSync(templatePath, 'utf8');
  // StackBlitz angular-cli layout: sources live under src/
  var ngCfg = JSON.parse(angularJson);
  var ngProj = ngCfg.projects.demo;
  ngProj.sourceRoot = 'src';
  var ngBuild = ngProj.architect.build.options;
  ngBuild.index = 'src/index.html';
  ngBuild.main = 'src/main.ts';
  ngBuild.polyfills = 'src/polyfills.ts';
  ngBuild.tsConfig = 'src/tsconfig.app.json';
  ngBuild.assets = ['src/favicon.ico', 'src/assets'];
  angularJson = JSON.stringify(ngCfg, null, 2);
  var count = 0;

  var controls = glob.sync('./src/app/*', {
    silent: true,
    ignore: ['./src/app/{images,common}/**', './src/app/ai-!(assistview)/**']
  }).map(function (c) {
    return toPosix(c).split('/').pop();
  }).filter(function (c) {
    return c !== 'common' && c !== 'images' && fs.statSync('./src/app/' + c).isDirectory();
  });

  controls.forEach(function (ControlsNames) {
    var componentFiles = glob.sync('./src/app/' + ControlsNames + '/**/*.component.ts', { silent: true });

    componentFiles.forEach(function (tsPath) {
      tsPath = toPosix(tsPath);
      var csshtmlPath = tsPath.split('/').pop().replace(/\.ts$/, '');
      if (csshtmlPath.indexOf('ai-') === 0) {
        return;
      }
      var paths = tsPath.substring(0, tsPath.lastIndexOf('/') + 1);
      var buildpath = csshtmlPath.replace('.component', '');
      var stackb = { 'angular.json': angularJson };

      // component / html / css parsing
      var compfile = fs.readFileSync(tsPath, 'utf8');
      var cssname = compfile.match(cssregex);
      cssname = cssname ? cssname[0].replace(/styleUrls(| ):(| )\[(| )'/g, '').replace("']", '') : null;
      if (cssname && cssname.indexOf(',')) {
        cssname = cssname.replace(/'/g, '').split(',')[0];
      }

      var htmlname = compfile.match(htmlregex);
      if (!htmlname) {
        console.warn('generate-stackblitz: no templateUrl, skipped ' + tsPath);
        return;
      }
      var htmNameRemove = /templateUrl:(| )'/g;
      if (htmlname.length > 1) {
        for (var w = 0; w < htmlname.length; w++) {
          compfile = compfile.replace(htmlname[w].replace(htmNameRemove, '').replace('\'', ''), 'app.component.html');
        }
        htmlname = htmlname[0].replace(htmNameRemove, '').replace('\'', '');
      } else {
        htmlname = htmlname[0].replace(htmNameRemove, '').replace('\'', '');
        compfile = compfile.replace(htmlname, 'app.component.html');
      }
      if (!fs.existsSync(paths + htmlname)) {
        console.warn('generate-stackblitz: missing template ' + paths + htmlname + ', skipped');
        return;
      }
      var htmlfile = fs.readFileSync(paths + htmlname, 'utf8');
      var stackbhtml = '<style>\r\n.control-section{\r\n    margin-top: 100px;\r\n}\r\n\r</style>\n';
      stackbhtml += getStringWithOutDescription(htmlfile, /('|")action-description/);
      stackbhtml = getStringWithOutDescription(stackbhtml, /('|")description/);
      var cssfile = (cssname && fs.existsSync(paths + cssname)) ? fs.readFileSync(paths + cssname, 'utf8') : '';

      // class / selector rewrite
      var classMatch = compfile.match(/export class\s+(\w+)/);
      if (classMatch) {
        compfile = compfile.replace(new RegExp('\\b' + classMatch[1] + '\\b', 'g'), 'AppComponent');
      }
      compfile = compfile.replace(selectorRegex, "selector: 'app-root',")
        .replace(classnameRegex, 'export class AppComponent ');
      compfile = compfile.replace(ConstSourceFilesRegex, '')
        .replace("@Inject('sourceFiles') private sourceFiles: any,", '')
        .replace("@Inject('sourceFiles') private sourceFiles: any", '')
        .replace("@Inject('sourceFiles') private sourceFiles:any", '');
      if (cssname) {
        compfile = compfile.replace(cssname, 'app.component.css');
      }

      // local imports (./foo, ./data.json)
      var imports = compfile.match(ImportDataRegex);
      if (imports) {
        imports.forEach(function (raw) {
          var found = raw.match(/'(| )\.\/(.*)'/g);
          if (!found) {
            return;
          }
          var imp = found[0].replace(/'/g, '');
          var isJson = imp.indexOf('.json') !== -1;
          var importFilePath = './src/app/' + ControlsNames + '/' + (isJson ? imp : imp + '.ts');
          if (!fs.existsSync(importFilePath)) {
            return;
          }
          var importFile = fs.readFileSync(importFilePath, 'utf8');
          var importFileName = imp.replace('./', '') + (isJson ? '' : '.ts');
          if (importFileName === 'overview-data.ts') {
            importFile = imagePathChange(importFile);
          }
          stackb[importFileName] = importFile.replace(imgRegex, assetsCdn);
        });
      }

      // app.component.ts
      var appComponent = compfile.replace(/styleUrls:(.*)/g, "styleUrls: ['app.component.css'],");
      [
        "import { SBDescriptionComponent } from '../common/dp.component';",
        "import { SBActionDescriptionComponent } from '../common/adp.component';",
        "import { SBDescriptionComponent } from '../../common/dp.component';",
        "import { SBActionDescriptionComponent } from '../../common/adp.component';"
      ].forEach(function (h) {
        appComponent = appComponent.replace(h, '');
      });
      ['SBDescriptionComponent', 'SBActionDescriptionComponent'].forEach(function (n) {
        appComponent = appComponent.replace(new RegExp('\\b' + n + '\\b\\s*,?', 'g'), '');
      });
      appComponent = appComponent.replace(imgRegex, assetsCdn);
      stackb['app.component.ts'] = appComponent;

      // module.ts parsing + extra (backup) sub components
      var modulePath = './src/app/' + ControlsNames + '/' + ControlsNames + '.module.ts';
      var modulefile = fs.existsSync(modulePath) ? fs.readFileSync(modulePath, 'utf8') : '';
      var backups = modulefile.match(/'(.*).backup'/g);
      if (backups) {
        backups.forEach(function (b) {
          var tsName = b.replace(/'/g, '').replace('./', '');
          var backupPath = paths + tsName + '.ts';
          if (!fs.existsSync(backupPath)) {
            return;
          }
          var backupTS = fs.readFileSync(backupPath, 'utf8');
          var selMatch = backupTS.match(/selector(| ):(| )'(.*)'/g);
          var htmlMatch = backupTS.match(/templateUrl(| ):(| )'(.*)'/g);
          var cssMatch = backupTS.match(/styleUrls(| ):(.*)'/g);
          if (!selMatch || !htmlMatch || !cssMatch) {
            return;
          }
          var selector = selMatch[0].replace(/selector+[^']+'/g, '').replace(/'/g, '');
          if (stackbhtml.indexOf(selector) !== -1) {
            var bHtml = htmlMatch[0].replace(/templateUrl+[^']+'/g, '').replace(/'/g, '');
            var bCss = cssMatch[0].replace(/styleUrls(.*)\['/g, '').replace(/'/g, '');
            stackb['app/app.subcomponent.html'] = fs.readFileSync(paths + bHtml, 'utf8');
            stackb['app/app.subcomponent.css'] = fs.readFileSync(paths + bCss, 'utf8');
            stackb['app/app.subcomponent.ts'] = backupTS
              .replace(bHtml, 'app.subcomponent.html')
              .replace(bCss, 'app.subcomponent.css');
          }
        });
      }

      // bootstrap files
      stackb['polyfills.ts'] = "import 'zone.js';";
      stackb['app/app.config.ts'] = "import { ApplicationConfig } from '@angular/core';\n\n export const appConfig: ApplicationConfig = { providers: [], };";
      stackb['main.ts'] = "import { bootstrapApplication } from '@angular/platform-browser'; \n\nimport { appConfig } from './app/app.config'; \n\nimport { AppComponent } from './app/app.component';\n\nbootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));";
      stackb['index.html'] = stackHtml;
      stackb['app.component.html'] = stackbhtml.replace(imgRegex, assetsCdn);
      stackb['app.component.css'] = cssfile.replace(imgRegex, assetsCdn) || '/* app styles */';

      // dependencies generation
      var names = [].concat(compfile.match(packageRegex) || [], modulefile.match(packageRegex) || []);
      var depend = {};
      names.filter(function (n, i) {
        return names.indexOf(n) === i;
      }).forEach(function (n) {
        var p = './node_modules/' + n + '/package.json';
        if (fs.existsSync(p)) {
          var deps = JSON.parse(fs.readFileSync(p, 'utf8')).dependencies;
          if (deps) {
            Object.keys(deps).forEach(function (d) {
              if (!depend[d]) {
                depend[d] = deps[d];
              }
            });
          }
        }
        if (!depend[n]) {
          depend[n] = '*';
        }
      });
      if (ControlsNames === 'schedule') {
        depend['@microsoft/signalr'] = '5.0.9';
      }
      ['animations', 'common', 'compiler', 'core', 'forms', 'platform-browser',
        'platform-browser-dynamic', 'router'].forEach(function (a) {
        depend['@angular/' + a] = ngVersion;
      });
      depend['@syncfusion/ej2-data'] = '*';
      // exact versions used by the official working StackBlitz
      var sbPinned = {
        '@syncfusion/ej2-base': '35.2.15',
        '@syncfusion/ej2-buttons': '35.2.12',
        '@syncfusion/ej2-compression': '35.2.12',
        '@syncfusion/ej2-pdf': '35.2.15',
        '@syncfusion/ej2-data': '35.2.12'
      };
      Object.keys(sbPinned).forEach(function (k) {
        if (depend[k]) {
          depend[k] = sbPinned[k];
        }
      });
      depend['markdown-spellcheck'] = '1.3.1';
      depend['codemirror'] = '5.65.15';
      depend['marked'] = '0.3.19';
      depend['@types/codemirror'] = '0.0.56';
      depend['@types/marked'] = '0.3.0';
      depend['@angular/http'] = '7.2.16';
      depend['rxjs-compat'] = '6.6.7';
      depend['reflect-metadata'] = '0.2.2';
      depend['core-js'] = '2.6.9';
      depend['fuse.js'] = '7.5.0';
      stackb['dependencies.json'] = JSON.stringify(depend);

      // srcLayout: place files where the StackBlitz angular-cli template expects them
      var srcLayout = {};
      Object.keys(stackb).forEach(function (k) {
        if (k === 'angular.json' || k === 'dependencies.json') {
          srcLayout[k] = stackb[k];
        } else if (k === 'main.ts' || k === 'polyfills.ts' || k === 'index.html' || k.indexOf('app/') === 0) {
          srcLayout['src/' + k] = stackb[k];
        } else {
          srcLayout['src/app/' + k] = stackb[k];
        }
      });
      stackb = srcLayout;

      // write src/source/<control>/<sample>-stackb.json
      var outDir = paths.replace('./src/app/', './src/source/');
      shelljs.mkdir('-p', outDir);
      fs.writeFileSync(outDir + buildpath + '-stackb.json', JSON.stringify(stackb), 'utf8');
      count++;
    });
  });

  console.log('generate-stackblitz: generated ' + count + ' stackb file(s)');
  done();
});

gulp.task('generate-source', gulp.series('copy-source', 'generate-stackblitz'));

gulp.task('build', gulp.series('generate-source', function (done) {
  shelljs.exec('npm run build:prod', function (exitCode, error) {
    console.log(error);
    done(exitCode);
  });
}));

gulp.task('styles-replace', gulp.series(function (done) {
  var nos = glob.sync('node_modules/@syncfusion/ej2/*.css');
  for (var j = 0; j < nos.length; j++) {
    var htmlfile = fs.readFileSync(nos[j], 'utf8');
    fs.writeFileSync('./src/styles/' + nos[j].split('/')[3], htmlfile, 'utf8');
  }
  done();
}));

/**
 * Compile all themes
 */
gulp.task('styles-all', function (done) {
    var nos = glob.sync('node_modules/@syncfusion/ej2/!(*-lite).css');
  for (var j = 0; j < nos.length; j++) {
    var htmlfile = fs.readFileSync(nos[j], 'utf8');
    fs.writeFileSync('./src/styles/' + nos[j].split('/')[3], htmlfile, 'utf8');
  }
  done();
});

gulp.task('Angular-latest-changes', gulp.series(function (done) {
  var componentTs = glob.sync('./src/app/**/**.component.ts', {
    silent: true,
    ignore: ['/src/app/common/**/*.*', '/src/app/common']
  });
  for (tsFile of componentTs) {
    if (tsFile.indexOf('./src/app/common/') === -1) {
      var tsfileCnt = fs.readFileSync(tsFile, 'utf8');
      tsfileCnt = tsfileCnt.replace('* as data', 'data').replace('* as dataSource', 'dataSource').replace('* as Data', 'Data');
      tsfileCnt = tsfileCnt.replace('window.navigator.msSaveBlob', '(window.navigator as any).msSaveBlob').replace('window.navigator.msSaveOrOpenBlob', '(window.navigator as any).msSaveOrOpenBlob');
      tsfileCnt = tsfileCnt.replace(`import { debugOutputAstAsTypeScript } from '@angular/compiler';`, '');
      fs.writeFileSync(tsFile, tsfileCnt, 'utf8');
    }
  }
  done();
}));

/**
 * Open in New Window pages (port of ej2-documents-sample-helper ng.js "open-new").
 * Builds one standalone Angular app ("window" project) per sample and writes it to
 * OpenNewSamples/<control>/<sample>/ so it is served at <site>/<control>/<sample>.
 * Optional filters:  gulp open-new --control pdf --sample default
 */
function camelCase(str) {
  return str.replace(/(?:^\w|[A-Z]|\b\w)/g, function (word) {
    return word.toUpperCase();
  }).replace(/\s+/g, '').replace(/\-/g, ' ');
}

function getDescription(file, desc) {
  var line = file.split('\n');
  var dstartline = null;
  for (var i = 0; i < line.length; i++) {
    if (desc.test(line[i])) {
      dstartline = i + 1;
    }
    if (dstartline && /\/div/.test(line[i])) {
      return line.slice(dstartline, i).join('\n');
    }
  }
  return '';
}

gulp.task('open-new', function (done) {
  var argOf = function (name) {
    var idx = process.argv.indexOf('--' + name);
    return idx > -1 ? process.argv[idx + 1] : null;
  };
  var onlyControl = argOf('control');
  var onlySample = argOf('sample');

  var selectorRegex = /selector(| ):[^,]+,/g;
  var classnameRegex = /export class[^{]+/;
  var ConstSourceFilesRegex = /sourceFiles.files(| )=(| )\[(.*)\](| );/g;
  var cssregex = /styleUrls(| ):(| )\[(.*)\]/g;
  var htmlregex = /templateUrl(| ):(| )'(.*)'/g;
  var ImportDataRegex = /from\s{1,3}'(| )\.\/(.*)'|require\s{0,1}\('(| )\.\/(.*)'\)/g;

  var ngjson = JSON.parse(fs.readFileSync('./angular.json', 'utf8'));
  if (!ngjson.projects.window) {
    return done(new Error('open-new: angular.json has no "window" project'));
  }

  // projects/window scaffold (what "ng generate application window" creates)
  var win = './projects/window';
  shelljs.rm('-rf', './projects');
  shelljs.mkdir('-p', win + '/src/app', win + '/src/assets');
  shelljs.cp('-f', './src/favicon.ico', win + '/src/favicon.ico');
  fs.writeFileSync(win + '/src/styles.css', '', 'utf8');
  fs.writeFileSync(win + '/src/typings.d.ts', 'declare module "*.json" {\n  const value: any;\n  export default value;\n}', 'utf8');
  fs.writeFileSync(win + '/tsconfig.app.json', JSON.stringify({
    extends: '../../tsconfig.json',
    compilerOptions: { outDir: '../../out-tsc/app', types: [] },
    include: ['src/**/*.ts'],
    exclude: ['src/**/*.spec.ts']
  }, null, 2), 'utf8');
  fs.writeFileSync(win + '/src/app/app.config.ts',
    "import { ApplicationConfig } from '@angular/core';\nexport const appConfig: ApplicationConfig = {\n  providers: []\n};\n", 'utf8');
  fs.writeFileSync(win + '/src/main.ts',
    "import { bootstrapApplication } from '@angular/platform-browser';\nimport { appConfig } from './app/app.config';\nimport { AppComponent } from './app/app.component';\n\nbootstrapApplication(AppComponent, appConfig)\n  .catch((err) => console.error(err));", 'utf8');
  shelljs.mkdir('-p', './OpenNewSamples');
  shelljs.cp('-rf', './src/styles', win + '/');
  shelljs.rm('-rf', './OpenNewSamples/styles');
  shelljs.cp('-rf', './src/styles', './OpenNewSamples/');

  var opennewstyle = fs.readFileSync('./src/openInNew.html', 'utf8');
  var bodyScript = '\n<!-- Google Tag Manager (noscript) -->\n' +
    '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-P3WXFWCW" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n' +
    '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-W8WD8WN" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n' +
    '<!-- End Google Tag Manager (noscript) -->\n' +
    '<div hidden id="sync-analytics" data-queue="EJ2 - Angular - Demos"></div>';
  var gtm = function (id) {
    return '<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({\'gtm.start\':\n' +
      'new Date().getTime(),event:\'gtm.js\'});var f=d.getElementsByTagName(s)[0],\n' +
      'j=d.createElement(s),dl=l!=\'dataLayer\'?\'&l=\'+l:\'\';j.async=true;j.src=\n' +
      '\'https://www.googletagmanager.com/gtm.js?id=\'+i+dl;f.parentNode.insertBefore(j,f);\n' +
      '})(window,document,\'script\',\'dataLayer\',\'' + id + '\');</script>\n';
  };
  var headScript = '<head>\n<script>\nvar orgin = location.origin;\nvar baseref = location.href.split(\'#\')[0].replace(orgin, \'\');\n' +
    'if (baseref.charAt(baseref.length - 1) !== \'/\') {\n baseref += \'/\';\n}\ndocument.write(\'<base href="\' + baseref + \'">\');\n</script>\n' +
    '<!-- Google Tag Manager -->\n' + gtm('GTM-P3WXFWCW') + gtm('GTM-W8WD8WN') + '<!-- End Google Tag Manager -->';

  var controls = glob.sync('./src/app/*', {
    silent: true,
    ignore: ['./src/app/{images,common}/**', './src/app/ai-!(assistview)/**']
  }).map(function (c) { return toPosix(c).split('/').pop(); }).filter(function (c) {
    return c !== 'common' && c !== 'images' && fs.statSync('./src/app/' + c).isDirectory() && (!onlyControl || c === onlyControl);
  });

  var built = 0;
  var failed = [];
  controls.forEach(function (ControlsNames) {
    glob.sync('./src/app/' + ControlsNames + '/**/*.component.ts', { silent: true }).forEach(function (tsPath) {
      tsPath = toPosix(tsPath);
      var csshtmlPath = tsPath.split('/').pop().replace(/\.ts$/, '');
      if (csshtmlPath.indexOf('ai-') === 0) {
        return;
      }
      var buildpath = csshtmlPath.replace('.component', '');
      if (onlySample && buildpath !== onlySample) {
        return;
      }
      var paths = tsPath.substring(0, tsPath.lastIndexOf('/') + 1);
      var compfile = fs.readFileSync(tsPath, 'utf8');

      // css / html names
      var cssname = compfile.match(cssregex);
      cssname = cssname ? cssname[0].replace(/styleUrls(| ):(| )\[(| )'/g, '').replace("']", '') : null;
      if (cssname && cssname.indexOf(',')) {
        cssname = cssname.replace(/'/g, '').split(',')[0];
      }
      var htmlname = compfile.match(htmlregex);
      if (!htmlname) {
        console.warn('open-new: no templateUrl, skipped ' + tsPath);
        return;
      }
      var htmNameRemove = /templateUrl:(| )'/g;
      if (htmlname.length > 1) {
        for (var w = 0; w < htmlname.length; w++) {
          compfile = compfile.replace(htmlname[w].replace(htmNameRemove, '').replace('\'', ''), 'app.component.html');
        }
        htmlname = htmlname[0].replace(htmNameRemove, '').replace('\'', '');
      } else {
        htmlname = htmlname[0].replace(htmNameRemove, '').replace('\'', '');
        compfile = compfile.replace(htmlname, 'app.component.html');
      }
      if (!fs.existsSync(paths + htmlname)) {
        console.warn('open-new: missing template ' + paths + htmlname + ', skipped');
        return;
      }
      var htmlfile = fs.readFileSync(paths + htmlname, 'utf8');

      // action description goes on top, description stays at the bottom
      var adesc1 = getDescription(htmlfile, /('|")action-description/);
      htmlfile = getStringWithOutDescription(htmlfile, /('|")action-description/);
      htmlfile = '<div style="padding-left: 20px;">\n' + adesc1 + htmlfile + '</div>';
      if (htmlfile.indexOf('<div id="description-section">Description</div>') === -1) {
        htmlfile = htmlfile.replace('<div id="description">', '<div id="description-section">Description</div>\n<div id="description">');
      }
      var cssfile = (cssname && fs.existsSync(paths + cssname)) ? fs.readFileSync(paths + cssname, 'utf8') : '';

      // component class / selector
      var classMatch = compfile.match(/export class\s+(\w+)/);
      if (classMatch) {
        compfile = compfile.replace(new RegExp('\\b' + classMatch[1] + '\\b', 'g'), 'AppComponent');
      }
      compfile = compfile.replace(selectorRegex, "selector: 'app-root',").replace(classnameRegex, 'export class AppComponent ');
      compfile = compfile.replace(ConstSourceFilesRegex, '')
        .replace("@Inject('sourceFiles') private sourceFiles: any,", '')
        .replace("@Inject('sourceFiles') private sourceFiles: any", '')
        .replace("@Inject('sourceFiles') private sourceFiles:any", '');
      if (cssname) {
        compfile = compfile.replace(cssname, 'app.component.css');
      }

      // re-point relative imports at the original sample folder
      compfile = compfile.split('\n').map(function (line) {
        if (/\.\.\/common\//.test(line)) {
          return line.replace(/('|")+[\.\.\/]+common\//g, "'../../../../src/app/common/");
        }
        if (line.indexOf("'image':") !== -1 || line.indexOf('"image":') !== -1 || line.indexOf('images') !== -1) {
          return line;
        }
        line = line.replace(/'(| )\.\//g, "'./../../../../src/app/" + ControlsNames + '/');
        var importData = line.match(ImportDataRegex);
        if (importData) {
          importData.forEach(function (d) {
            line = line.replace(d, d.replace(/'..\//g, "'./../../../../src/app/" + ControlsNames + '/'));
          });
        }
        return line;
      }).join('\n');

      fs.writeFileSync(win + '/src/app/app.component.html', imagePathChange(htmlfile), 'utf8');
      fs.writeFileSync(win + '/src/app/app.component.css', imagePathChange(cssfile), 'utf8');
      fs.writeFileSync(win + '/src/app/app.component.ts', imagePathChange(compfile), 'utf8');

      // index.html: header, SEO title / heading / description
      var ControlName = ({"spreadsheet":"Spreadsheet"})[ControlsNames] || camelCase(ControlsNames);
      var sampleName = camelCase(buildpath);
      var meta = '<meta name="description" content="This example demonstrates the ' + sampleName + ' functionality within the Angular ' + ControlName + ' Component. Explore here for more details." />';
      var headerDesc = '<div id="sample-bread-crumb" class="sb-bread-crumb">\n' +
        '<h1 class="sb-bread-crumb-text"> Example for ' + sampleName + ' in Angular ' + ControlName + ' Component</h1>\n' +
        '<h2 class="sb-bread-crumb-text">\n' +
        '<div class="category-text bread-ctext"><a href="https://document.syncfusion.com/demos/document-library/angular/#/tailwind3/' + ControlsNames + '/' + buildpath + '"><span>' + ControlName + '</span></a></div>\n' +
        '<div class="category-seperator sb-icons"> / </div>\n' +
        '<div class="crumb-sample">' + sampleName + '</div>\n</h2>\n</div>';
      var index = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Window</title>\n' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
        '<link rel="icon" type="image/x-icon" href="favicon.ico">\n</head>\n<body>\n<app-root></app-root>\n</body>\n</html>';
      index = index.replace('</head>',
        '<link href="../../styles/material.css" rel="stylesheet">\n' +
        '<link href="../../styles/OpenNew.css" rel="stylesheet">\n' +
        '<link href="https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/css/bootstrap.min.css" rel="stylesheet"/>\n</head>');
      index = index.replace(/<title>.*<\/title>/, '<title>Angular ' + ControlName + ' ' + sampleName + ' Example - Syncfusion Demos</title>\n' + meta);
      index = index.replace('<app-root></app-root>', headerDesc + '\n<app-root></app-root>');
      index = index.replace('<body>', '<body class="ej2-new">' + bodyScript + '\n' + opennewstyle);
      index = index.replace('<head>', headScript);
      fs.writeFileSync(win + '/src/index.html', index, 'utf8');

      var cmd = 'node ./node_modules/@angular/cli/bin/ng build window --configuration production --output-hashing none';
      var res = shelljs.exec(cmd);
      if (res.code !== 0) {
        failed.push(ControlsNames + '/' + buildpath);
        return;
      }
      var filesPath = 'OpenNewSamples/' + ControlsNames + '/' + buildpath;
      shelljs.rm('-rf', filesPath);
      shelljs.mkdir('-p', filesPath);
      shelljs.cp('-rf', './dist/window/browser/*', filesPath);
      built++;
    });
  });
  console.log('open-new: built ' + built + ' page(s)' + (failed.length ? ', FAILED: ' + failed.join(', ') : ''));
  done(failed.length ? new Error('open-new: ' + failed.length + ' build(s) failed') : undefined);
});
