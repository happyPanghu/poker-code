Pod::Spec.new do |s|
  s.name = 'PineRoomSocket'
  s.version = '1.0.0'
  s.summary = 'System WebSocket transport for the poker room'
  s.homepage = 'https://47.102.46.194'
  s.license = 'MIT'
  s.author = 'ai好友桌'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
end
