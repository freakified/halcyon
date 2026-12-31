#
# This file is the default set of rules to compile a Pebble application.
#
# Feel free to customize this to your needs.
#
import os
import os.path
from waflib import Logs

top = '.'
out = 'build'

CONFIG_PAGE_DIR = 'config-page'
CONFIG_PAGE_DIST = os.path.join(CONFIG_PAGE_DIR, 'dist', 'index.html')
CONFIG_PAGE_INPUTS = [
    os.path.join(CONFIG_PAGE_DIR, 'index.html'),
    os.path.join(CONFIG_PAGE_DIR, 'package.json'),
    os.path.join(CONFIG_PAGE_DIR, 'tsconfig.json'),
    os.path.join(CONFIG_PAGE_DIR, 'vite.config.mjs'),
]


def _config_page_needs_build(root_path):
    dist_path = os.path.join(root_path, CONFIG_PAGE_DIST)
    if not os.path.exists(dist_path):
        return True

    dist_mtime = os.path.getmtime(dist_path)

    for rel_path in CONFIG_PAGE_INPUTS:
        full_path = os.path.join(root_path, rel_path)
        if os.path.exists(full_path) and os.path.getmtime(full_path) > dist_mtime:
            return True

    src_dir = os.path.join(root_path, CONFIG_PAGE_DIR, 'src')
    for dirpath, _dirnames, filenames in os.walk(src_dir):
        for filename in filenames:
            if os.path.getmtime(os.path.join(dirpath, filename)) > dist_mtime:
                return True

    return False


def _build_config_page(ctx):
    root_path = ctx.path.abspath()
    if not _config_page_needs_build(root_path):
        return

    Logs.info('Building config page (config-page/dist/index.html)...')
    ret = ctx.exec_command(['pnpm', '--dir', CONFIG_PAGE_DIR, 'build'], cwd=root_path)
    if ret != 0:
        ctx.fatal('Failed to build config page (exit code {})'.format(ret))


def options(ctx):
    ctx.load('pebble_sdk')


def configure(ctx):
    """
    This method is used to configure your build. ctx.load(`pebble_sdk`) automatically configures
    a build for each valid platform in `targetPlatforms`. Platform-specific configuration: add your
    change after calling ctx.load('pebble_sdk') and make sure to set the correct environment first.
    Universal configuration: add your change prior to calling ctx.load('pebble_sdk').
    """
    ctx.load('pebble_sdk')


def build(ctx):
    ctx.load('pebble_sdk')

    build_worker = os.path.exists('worker_src')
    binaries = []

    cached_env = ctx.env
    for platform in ctx.env.TARGET_PLATFORMS:
        ctx.env = ctx.all_envs[platform]
        ctx.set_group(ctx.env.PLATFORM_NAME)
        app_elf = '{}/pebble-app.elf'.format(ctx.env.BUILD_DIR)
        ctx.pbl_build(source=ctx.path.ant_glob('src/c/**/*.c'), target=app_elf, bin_type='app')

        if build_worker:
            worker_elf = '{}/pebble-worker.elf'.format(ctx.env.BUILD_DIR)
            binaries.append({'platform': platform, 'app_elf': app_elf, 'worker_elf': worker_elf})
            ctx.pbl_build(source=ctx.path.ant_glob('worker_src/c/**/*.c'),
                          target=worker_elf,
                          bin_type='worker')
        else:
            binaries.append({'platform': platform, 'app_elf': app_elf})
    ctx.env = cached_env

    _build_config_page(ctx)

    ctx.set_group('bundle')
    ctx.pbl_bundle(binaries=binaries,
                   js=ctx.path.ant_glob(['src/pkjs/**/*.js',
                                         'src/pkjs/**/*.json',
                                         'src/common/**/*.js']),
                   js_entry_file='src/pkjs/index.js')
