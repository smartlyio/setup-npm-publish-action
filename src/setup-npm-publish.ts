import * as core from '@actions/core'
import * as exec from '@actions/exec'

import * as path from 'path'
import {constants, promises as fs} from 'fs'

const GIT_EXTRAHEADER_KEY = 'http.https://github.com/.extraheader'
const SENSITIVE_NPM_KEY = /(^|:)(_?authToken|_?auth|_?password|otp)$/i

function encodeGitBasicCredential(githubToken: string): string {
  return Buffer.from(`x-access-token:${githubToken}`).toString('base64')
}

export function authHeader(githubToken: string): string {
  return `basic ${encodeGitBasicCredential(githubToken)}`
}

export async function npmSet(
  cwd: string,
  key: string,
  value: string
): Promise<void> {
  const trimmedValue = value.trim()
  if (trimmedValue && SENSITIVE_NPM_KEY.test(key.trim())) {
    core.setSecret(trimmedValue)
  }
  const options = {cwd, silent: true}

  await exec.exec(
    'npm',
    ['config', 'set', '--location', 'project', key, value],
    options
  )
}

export async function updateNpmrc(
  npmrcPath: string,
  contents: string | null
): Promise<void> {
  const npmrcDirectory = path.dirname(path.resolve(npmrcPath))

  if (contents) {
    const lines = contents.trim().split('\n')

    core.info(`Updating npm configuration ${npmrcPath}`)
    for (const line of lines) {
      if (line.match(/^\s*#/)) {
        continue
      }
      const match = line.match(
        /^(?<key>[^=]+?)\s*=\s*(?<value>.*?)(?<comment> #.*)?$/
      )
      if (match && match.groups) {
        const key = match.groups.key
        const value = match.groups.value
        if (key.match(/(^|:)always-auth$/)) {
          core.warning(
            'always-auth is not supported by npm config set; writing it manually to the file'
          )
          await fs.appendFile(npmrcPath, `\n${key} = ${value}\n`)
        } else {
          await npmSet(npmrcDirectory, key, value)
        }
      }
    }
  }
}

export async function setupNpmPublish(
  email: string,
  username: string,
  githubToken: string | null,
  token: string | null,
  npmrcPath: string,
  npmrcDidExist: boolean
): Promise<void> {
  if (githubToken) {
    core.setSecret(githubToken)
    core.setSecret(encodeGitBasicCredential(githubToken))
  }

  await updateNpmrc(npmrcPath, token)

  core.info(`Marking ${npmrcPath} as unmodified to avoid committing the keys`)
  if (npmrcDidExist) {
    await exec.exec('git', ['update-index', '--assume-unchanged', npmrcPath])
  } else {
    core.info(`${npmrcPath} did not exist before running the action`)
    // Mark it as excluded locally
    try {
      await fs.access('.git/info/exclude', constants.F_OK)
      await fs.appendFile('.git/info/exclude', `\n${npmrcPath}\n`)
    } catch {
      core.info('The .git folder does not exist')
    }
  }

  if (githubToken) {
    core.info('Setting up git config for commit user')
    await exec.exec('git', ['config', 'user.email', email])
    await exec.exec('git', ['config', 'user.name', username])

    // actions/checkout already persists its own extraheader in an included config file.
    // Git sends every value, so a second Authorization header makes GitHub reject the push with 400.
    const headerExists =
      (await exec.exec('git', ['config', '--get', GIT_EXTRAHEADER_KEY], {
        ignoreReturnCode: true,
        silent: true
      })) === 0
    if (headerExists) {
      core.info(
        'git extraheader already set (e.g. by actions/checkout); not adding another'
      )
    } else {
      core.info('Setting up git config for token authentication')
      await exec.exec(
        'git',
        [
          'config',
          GIT_EXTRAHEADER_KEY,
          `AUTHORIZATION: ${authHeader(githubToken)}`
        ],
        {silent: true}
      )
    }
  } else {
    core.saveState('skipGitToken', 'true')
    core.info('skipping git setup: GITHUB_TOKEN not provided')
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath, constants.F_OK)
    return true
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as {code?: unknown}).code === 'ENOENT'
    ) {
      return false
    }
    throw error
  }
}

export async function cleanupNpmPublish(
  npmrcPath: string,
  npmrcInGitExcluded: boolean
): Promise<void> {
  const gitTokenSkipped = core.getState('skipGitToken') === 'true'
  const errors: Error[] = []

  let isGitRepo = true
  try {
    await exec.exec('git', ['rev-parse', '--is-inside-work-tree'])
  } catch {
    isGitRepo = false
  }

  if (isGitRepo && !gitTokenSkipped) {
    core.info('Unsetting git config')
    try {
      // Ignore the exit code: nothing to unset when the header came from actions/checkout
      await exec.exec('git', ['config', '--unset', GIT_EXTRAHEADER_KEY], {
        ignoreReturnCode: true,
        silent: true
      })
      await exec.exec('git', ['config', '--unset', 'user.email'], {
        ignoreReturnCode: true,
        silent: true
      })
      await exec.exec('git', ['config', '--unset', 'user.name'], {
        ignoreReturnCode: true,
        silent: true
      })
    } catch (error) {
      errors.push(error instanceof Error ? error : new Error(String(error)))
    }
  }

  core.info('Shredding files containing secrets')
  try {
    const npmrcExists = await fileExists(npmrcPath)

    if (npmrcInGitExcluded || !isGitRepo) {
      if (npmrcExists) {
        await exec.exec('shred', ['-zfu', npmrcPath])
      } else {
        core.info(`${npmrcPath} does not exist; skipping shred`)
      }
    } else {
      if (npmrcExists) {
        await exec.exec('shred', ['-zf', npmrcPath])
      } else {
        core.info(`${npmrcPath} does not exist; skipping shred`)
      }
      await exec.exec('git', [
        'update-index',
        '--no-assume-unchanged',
        npmrcPath
      ])
      await exec.exec('git', ['checkout', '--', npmrcPath])
    }
  } catch (error) {
    errors.push(error instanceof Error ? error : new Error(String(error)))
  }

  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new Error(errors.map(error => error.message).join('; '))
  }
}
