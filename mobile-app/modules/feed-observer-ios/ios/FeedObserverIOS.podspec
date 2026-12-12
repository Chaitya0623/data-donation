Pod::Spec.new do |s|
  s.name           = 'FeedObserverIOS'
  s.version        = '1.0.0'
  s.summary        = 'Reads the snapshots written by the Arbiter broadcast extension'
  s.description    = 'The app side of the iOS feed reader: status, batches, and the broadcast picker button.'
  s.author         = 'SimPPL'
  s.homepage       = 'https://simppl.org'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ReplayKit'
  s.source_files   = '**/*.swift'
end
