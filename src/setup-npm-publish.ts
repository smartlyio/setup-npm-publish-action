import * as core from '@actions/core'
import * as exec from '@actions/exec'

import * as path from 'path'
import {constants, promises as fs} from 'fs'

export function authHeader(githubToken: string): string {
  return `basic ${Buffer.from(`x-access-token:${githubToken}`).toString('base64')}`
}

export async function npmSet(
  cwd: string,
  key: string,
  value: string
): Promise<void> {
  const options = {cwd}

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

    core.info('Setting up git config for token authentication')
    await exec.exec('git', [
      'config',
      'http.https://github.com/.extraheader',
      `AUTHORIZATION: ${authHeader(githubToken)}`
    ])
  } else {
    core.saveState('skipGitToken', 'true')
    core.info('skipping git setup: GITHUB_TOKEN not provided')
  }
}

export async function cleanupNpmPublish(
  npmrcPath: string,
  npmrcInGitExcluded: boolean
): Promise<void> {
  const gitTokenSkipped = core.getState('skipGitToken') === 'true'

  core.info('Shredding files containing secrets')

  let isGitRepo = true
  try {
    await exec.exec('git', ['rev-parse', '--is-inside-work-tree'])
  } catch {
    isGitRepo = false
  }

  if (npmrcInGitExcluded || !isGitRepo) {
    await exec.exec('shred', ['-zfu', npmrcPath])
  } else {
    await exec.exec('shred', ['-zf', npmrcPath])
    await exec.exec('git', ['update-index', '--no-assume-unchanged', npmrcPath])
    await exec.exec('git', ['checkout', '--', npmrcPath])
  }

  if (isGitRepo && !gitTokenSkipped) {
    core.info('Unsetting git config')
    await exec.exec('git', ['config', '--unset', 'user.email'])
    await exec.exec('git', ['config', '--unset', 'user.name'])
    await exec.exec('git', [
      'config',
      '--unset',
      'http.https://github.com/.extraheader'
    ])
  }
}
