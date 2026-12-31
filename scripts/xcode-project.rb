# Sets what the template leaves out of ios/App/App.xcodeproj: iPhone only,
# iOS 16, version, entitlements, privacy manifest, and (for tests only) the
# UI test target and a scheme that runs it.
require 'xcodeproj'
require 'fileutils'

version, build, test = ARGV
root = File.expand_path('..', __dir__)
project_path = File.join(root, 'ios/App/App.xcodeproj')
project = Xcodeproj::Project.open(project_path)
app = project.targets.find { |t| t.name == 'App' } or abort('no App target')
group = project.main_group['App'] or abort('no App group')

%w[App.entitlements PrivacyInfo.xcprivacy].each do |name|
  FileUtils.cp(File.join(root, 'ios-extra/app', name), File.join(root, 'ios/App/App', name))
end
group.new_file('App.entitlements')
app.add_resources([group.new_file('PrivacyInfo.xcprivacy')])

(project.build_configurations + app.build_configurations).each do |c|
  c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
end
app.build_configurations.each do |c|
  s = c.build_settings
  s['TARGETED_DEVICE_FAMILY'] = '1'
  s['SUPPORTS_MAC_DESIGNED_FOR_IPHONE_IPAD'] = 'NO'
  s['SUPPORTS_XR_DESIGNED_FOR_IPHONE_IPAD'] = 'NO'
  s['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements'
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.tyrellpowe.nononsensecal'
  s['MARKETING_VERSION'] = version
  s['CURRENT_PROJECT_VERSION'] = build
end
attributes = project.root_object.attributes['TargetAttributes'] ||= {}
(attributes[app.uuid] ||= {})['SystemCapabilities'] = { 'com.apple.HealthKit' => { 'enabled' => 1 } }

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.set_launch_target(app)

if test == '1'
  tests = project.new_target(:ui_test_bundle, 'AppUITests', :ios, '16.0')
  tests.add_dependency(app)
  sources = project.main_group.new_group('AppUITests', File.join(root, 'ios-extra/uitests'))
  Dir[File.join(root, 'ios-extra/uitests/*.swift')].sort.each do |f|
    tests.add_file_references([sources.new_file(f)])
  end
  tip_files = project.main_group.new_group('Tips', File.join(root, 'ios-extra/tips'))
  tests.add_file_references([tip_files.new_file(File.join(root, 'ios-extra/tips/TipsTests.swift'))])
  tests.add_resources([tip_files.new_file(File.join(root, 'ios-extra/tips/Tips.storekit'))])
  tests.build_configurations.each do |c|
    s = c.build_settings
    s['TEST_TARGET_NAME'] = 'App'
    s['PRODUCT_NAME'] = '$(TARGET_NAME)'
    s['GENERATE_INFOPLIST_FILE'] = 'YES'
    s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.tyrellpowe.nononsensecal.uitests'
    s['SWIFT_VERSION'] = '5.0'
    s['TARGETED_DEVICE_FAMILY'] = '1'
  end
  (attributes[tests.uuid] ||= {})['TestTargetID'] = app.uuid

  # two tiny apps that write samples, standing in for a watch and a phone (tests only)
  seeds = project.main_group.new_group('Seeder', File.join(root, 'ios-extra/seeder'))
  seed_source = seeds.new_file(File.join(root, 'ios-extra/seeder/Seeder.swift'))
  { 'SeedWatch' => 'seedwatch', 'SeedPhone' => 'seedphone' }.each do |name, suffix|
    seeder = project.new_target(:application, name, :ios, '16.0')
    seeder.add_file_references([seed_source])
    seeder.build_configurations.each do |c|
      s = c.build_settings
      s['PRODUCT_NAME'] = '$(TARGET_NAME)'
      s['PRODUCT_BUNDLE_IDENTIFIER'] = "com.tyrellpowe.nononsensecal.#{suffix}"
      s['GENERATE_INFOPLIST_FILE'] = 'YES'
      s['INFOPLIST_KEY_NSHealthShareUsageDescription'] = 'Test data.'
      s['INFOPLIST_KEY_NSHealthUpdateUsageDescription'] = 'Writes test data.'
      s['INFOPLIST_KEY_UILaunchScreen_Generation'] = 'YES'
      s['CODE_SIGN_ENTITLEMENTS'] = File.join(root, 'ios-extra/app/App.entitlements')
      s['SWIFT_VERSION'] = '5.0'
      s['TARGETED_DEVICE_FAMILY'] = '1'
    end
    tests.add_dependency(seeder)
  end
  scheme.add_test_target(tests)
end

project.save
scheme.save_as(project_path, 'App', true)
puts "project set: #{version} (#{build}), test=#{test}"
