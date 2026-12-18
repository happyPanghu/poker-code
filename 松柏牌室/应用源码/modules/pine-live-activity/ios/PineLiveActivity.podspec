Pod::Spec.new do |s|
  s.name = 'PineLiveActivity'
  s.version = '1.0.0'
  s.summary = 'Dynamic Island and Lock Screen Live Activity for AI Friends Table'
  s.homepage = 'https://47.102.46.194'
  s.license = 'MIT'
  s.author = 'ai好友桌'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.source_files = '*.swift'
  s.frameworks = 'ActivityKit'
  s.dependency 'ExpoModulesCore'
end
