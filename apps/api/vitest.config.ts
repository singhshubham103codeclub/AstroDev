import path from 'path';
import ts from 'typescript';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Transpiles API TypeScript files with emitDecoratorMetadata enabled so NestJS
 * constructor dependency injection metadata is preserved under Vitest.
 */
function nestjsDecoratorMetadataPlugin(): Plugin {
  return {
    name: 'astrodev-nestjs-decorator-metadata',
    enforce: 'pre',
    transform(code, id) {
      const filePath = id.split('?')[0] ?? id;
      if (
        !filePath.endsWith('.ts') ||
        filePath.endsWith('.d.ts') ||
        /[\\/]node_modules[\\/]/.test(filePath)
      ) {
        return null;
      }

      const result = ts.transpileModule(code, {
        fileName: filePath,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          isolatedModules: true,
          sourceMap: true,
          inlineSources: true,
        },
      });

      return {
        code: result.outputText,
        map: result.sourceMapText ? JSON.parse(result.sourceMapText) : null,
      };
    },
  };
}

export default defineConfig({
  esbuild: false,
  plugins: [nestjsDecoratorMetadataPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.ts'],
    exclude: ['src/**/*.pg.{test,spec}.ts'],
  },
});
