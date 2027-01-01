import hashlib
import json
import plistlib
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


def require(condition, description):
    if not condition:
        raise SystemExit(description)


def xcrun(command, *args):
    return subprocess.check_output(['xcrun', command, *map(str, args)], text=True)


def platform_and_arch(binary):
    architectures = xcrun('lipo', '-archs', binary).split()
    build = xcrun('vtool', '-show-build', binary)
    platforms = re.findall(r'^\s*platform\s+(\S+)', build, flags=re.M)
    require(architectures == ['arm64'], f'{binary.name} has unexpected architectures {architectures}')
    require(bool(platforms) and set(platforms) == {'IOS'}, f'{binary.name} is not an iPhoneOS device binary: {platforms}')
    minimum = re.findall(r'^\s*minos\s+(\S+)', build, flags=re.M)
    return {'architectures': architectures, 'mach_o_platform': platforms[0], 'minos': minimum}


def linked_libraries(binary, frameworks):
    dependencies = [line.strip().split(' (', 1)[0] for line in xcrun('otool', '-L', binary).splitlines()[1:]]
    for dependency in dependencies:
        if dependency.startswith('@rpath/'):
            relative = dependency.removeprefix('@rpath/')
            require((frameworks / relative).is_file() or relative.startswith('libswift'),
                    f'{binary.name} requires an unbundled framework: {dependency}')
        if dependency.startswith('/Users/') or dependency.startswith('/private/'):
            raise SystemExit(f'{binary.name} links to a runner-local path: {dependency}')
    return dependencies


def read_entitlements(source, settings_path):
    settings = json.loads(settings_path.read_text())
    app_settings = next(entry['buildSettings'] for entry in settings if entry['target'] == 'MotionPulp')
    location = app_settings.get('CODE_SIGN_ENTITLEMENTS', '').strip()
    if not location:
        return {}
    return plistlib.loads((source / 'ios' / location).read_bytes())


def verify(ipa, app, source, settings, commit):
    prefix = 'Payload/MotionPulp.app/'
    with ZipFile(ipa) as archive:
        paths = set(archive.namelist())
        require(len(paths) == len(archive.infolist()), 'IPA contains duplicate paths')
        require(archive.testzip() is None, 'IPA failed a ZIP integrity check')
        require(all(name == 'Payload/' or name.startswith(prefix) and '..' not in PurePosixPath(name).parts
                    for name in paths), 'IPA has unexpected paths outside Payload/MotionPulp.app')
        info = plistlib.loads(archive.read(prefix + 'Info.plist'))
        require(info['CFBundlePackageType'] == 'APPL', 'The bundle is not an iOS application')
        require(info['CFBundleSupportedPlatforms'] == ['iPhoneOS'], 'Info.plist does not identify iPhoneOS')
        require(bool(info.get('MinimumOSVersion')), 'MinimumOSVersion is missing')
        binary = app / info['CFBundleExecutable']
        require(prefix + binary.name in paths, 'App executable is missing from the IPA')
        bundle_size = archive.getinfo(prefix + 'main.jsbundle').file_size
        require(bundle_size > 1024, 'Embedded React Native JavaScript bundle is missing or empty')
        require(prefix + 'embedded.mobileprovision' not in paths, 'IPA contains a provisioning profile')
        require(not any(path.startswith(prefix + '_CodeSignature/') for path in paths), 'The app bundle contains a signature')
        for dependency in (app / 'Frameworks').glob('*.framework'):
            require(prefix + str(dependency.relative_to(app)) + '/' + dependency.stem in paths,
                    f'{dependency.name} is missing from the IPA')
        for dependency in (app / 'Frameworks').glob('*.dylib'):
            require(prefix + str(dependency.relative_to(app)) in paths, f'{dependency.name} is missing from the IPA')

    signature = subprocess.run(['codesign', '--display', str(app)], capture_output=True, text=True)
    require(signature.returncode != 0 and 'code object is not signed at all' in signature.stderr,
            'Unable to confirm that the app executable is unsigned')
    frameworks = app / 'Frameworks'
    framework_binaries = [framework / framework.stem for framework in frameworks.glob('*.framework')]
    framework_binaries.extend(frameworks.glob('*.dylib'))
    dependencies = {str(item.relative_to(app)): {
        **platform_and_arch(item), 'links': linked_libraries(item, frameworks),
    } for item in [binary, *framework_binaries]}
    entitlements = read_entitlements(source, settings)
    capability_keys = ['aps-environment', 'com.apple.security.application-groups',
                       'com.apple.developer.associated-domains', 'com.apple.developer.applesignin']
    account_sensitive = [key for key in entitlements if key in capability_keys or key.startswith((
        'com.apple.developer.icloud', 'com.apple.developer.kernel.', 'com.apple.developer.ubiquity'))]
    with ipa.open('rb') as file:
        checksum = hashlib.file_digest(file, 'sha256').hexdigest()
    return {'commit': commit, 'archive': ipa.name, 'sha256': checksum,
            'size_bytes': ipa.stat().st_size, 'bundle_identifier': info['CFBundleIdentifier'],
            'minimum_ios_version': info['MinimumOSVersion'], 'javascript_bundle_bytes': bundle_size,
            'unsigned': True, 'dependencies': dependencies, 'requested_entitlements': entitlements,
            'entitlements_to_review_before_free_account_signing': account_sensitive}


if __name__ == '__main__':
    ipa, app, source, settings = map(Path, sys.argv[1:5])
    print(json.dumps(verify(ipa, app, source, settings, sys.argv[5]), indent=2, default=str))
