import * as core from '@actions/core'
import {cleanupNpmPublish, setupNpmPublish} from './setup-npm-publish'
import {constants, promises as fs} from 'fs'

function isPost(): boolean {
  // Will be false if the environment variable doesn't exist; true if it does.
  return !!process.env['STATE_isPost']
}

async function run(): Promise<void> {
  try {
    const post = isPost()
    core.saveState('isPost', post)
    const email: string = core.getInput('email')
    const username: string = core.getInput('username')
    const npmrcPath: string = core.getInput('npmrc-path')
    const githubToken: string | null = process.env['GITHUB_TOKEN'] || null
    const token: string | null = process.env['AUTH_TOKEN_STRING'] || null

    if (!post) {
      let npmrcExists = false
      try {
        await fs.access(npmrcPath, constants.F_OK)
        core.info(`${npmrcPath} file exists in the repo`)
        npmrcExists = true
      } catch {
        /* NOOP */
      }

      await setupNpmPublish(
        email,
        username,
        githubToken,
        token,
        npmrcPath,
        npmrcExists
      )
    } else {
      let npmrcInGitExcluded = false
      try {
        await fs.access('.git/info/exclude', constants.F_OK)
        const npmrcPathRegex = npmrcPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        npmrcInGitExcluded =
          (await fs.readFile('.git/info/exclude', 'utf-8')).match(
            new RegExp(`^${npmrcPathRegex}$`, 'm')
          ) != null
      } catch {
        /* NOOP */
      }

      await cleanupNpmPublish(npmrcPath, npmrcInGitExcluded)
    }
  } catch (error) {
    core.setFailed((error as Error).message)
  }
}

run()
