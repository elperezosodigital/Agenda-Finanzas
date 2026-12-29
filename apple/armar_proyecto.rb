# Vuelve a crear AgendaFinanzas.xcodeproj: gem install xcodeproj && ruby armar_proyecto.rb
# Solo hace falta si se agregan archivos fuera de Xcode.
require 'xcodeproj'
Dir.chdir(__dir__)
ID = 'com.elperezosodigital.agendafinanzas'
p = Xcodeproj::Project.new('AgendaFinanzas.xcodeproj')
p.root_object.development_region = 'es'
p.root_object.known_regions = %w[es Base]
comunes = { 'SWIFT_VERSION' => '5.0', 'MARKETING_VERSION' => '0.2', 'CURRENT_PROJECT_VERSION' => '2', 'CODE_SIGN_STYLE' => 'Automatic', 'GENERATE_INFOPLIST_FILE' => 'YES',
            'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon', 'INFOPLIST_KEY_CFBundleDisplayName' => 'Agenda Finanzas', 'DEVELOPMENT_TEAM' => '7QSA2NAQY9',
            'PRODUCT_NAME' => '$(TARGET_NAME)', 'ENABLE_USER_SCRIPT_SANDBOXING' => 'YES' }
app = p.new_target(:application, 'AgendaFinanzas', :ios, '17.0', nil, :swift)
reloj = p.new_target(:application, 'AgendaReloj', :watchos, '10.0', nil, :swift)
pruebas = p.new_target(:unit_test_bundle, 'Pruebas', :osx, '14.0', nil, :swift)
[app, reloj, pruebas].each { |t| t.frameworks_build_phase.files.to_a.each(&:remove_from_project) }
poner = lambda do |t, carpeta|
  g = p.main_group[carpeta] || p.main_group.new_group(carpeta, carpeta)
  Dir["#{carpeta}/*.swift"].sort.each { |f| r = g.files.find { |x| x.path == File.basename(f) } || g.new_file(File.basename(f)); t.source_build_phase.add_file_reference(r) }
  t.resources_build_phase.add_file_reference(g.new_file('Assets.xcassets')) if File.directory?("#{carpeta}/Assets.xcassets")
end
poner.(app, 'Compartido'); poner.(app, 'App'); poner.(reloj, 'Compartido'); poner.(reloj, 'Reloj'); poner.(pruebas, 'Pruebas')
privacidad = p.main_group['Compartido'].new_file('PrivacyInfo.xcprivacy')
[app, reloj].each { |t| t.resources_build_phase.add_file_reference(privacidad) }
%w[App-Info.plist Reloj-Info.plist App.entitlements].each { |f| p.main_group.new_file(f) }
app.build_configurations.each do |c|
  c.build_settings.merge!(comunes, 'PRODUCT_BUNDLE_IDENTIFIER' => ID, 'INFOPLIST_FILE' => 'App-Info.plist', 'SDKROOT' => 'auto',
    'SUPPORTED_PLATFORMS' => 'iphoneos iphonesimulator macosx', 'SUPPORTS_MACCATALYST' => 'NO', 'TARGETED_DEVICE_FAMILY' => '1,2', 'MACOSX_DEPLOYMENT_TARGET' => '14.0',
    'CODE_SIGN_ENTITLEMENTS[sdk=macosx*]' => 'App.entitlements', 'INFOPLIST_KEY_LSApplicationCategoryType' => 'public.app-category.productivity', 'INFOPLIST_KEY_NSCameraUsageDescription' => 'Para tomar fotos de sus recibos.',
    'INFOPLIST_KEY_NSLocalNetworkUsageDescription' => 'Para conectarse a su servidor en la casa.',
    'INFOPLIST_KEY_UIApplicationSceneManifest_Generation' => 'YES', 'INFOPLIST_KEY_UILaunchScreen_Generation' => 'YES',
    'INFOPLIST_KEY_UISupportedInterfaceOrientations' => 'UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight',
    'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../Frameworks'])
end
reloj.build_configurations.each do |c|
  c.build_settings.merge!(comunes, 'PRODUCT_BUNDLE_IDENTIFIER' => "#{ID}.reloj", 'INFOPLIST_FILE' => 'Reloj-Info.plist', 'INFOPLIST_KEY_WKApplication' => 'YES',
    'INFOPLIST_KEY_WKCompanionAppBundleIdentifier' => ID, 'TARGETED_DEVICE_FAMILY' => '4', 'SKIP_INSTALL' => 'YES', 'INFOPLIST_KEY_NSLocalNetworkUsageDescription' => 'Para conectarse a su servidor en la casa.')
end
pruebas.build_configurations.each do |c|
  c.build_settings.merge!('SWIFT_VERSION' => '5.0', 'GENERATE_INFOPLIST_FILE' => 'YES', 'PRODUCT_BUNDLE_IDENTIFIER' => "#{ID}.pruebas", 'DEVELOPMENT_TEAM' => '7QSA2NAQY9', 'CODE_SIGN_STYLE' => 'Automatic',
    'TEST_HOST' => '$(BUILT_PRODUCTS_DIR)/AgendaFinanzas.app/Contents/MacOS/AgendaFinanzas', 'BUNDLE_LOADER' => '$(TEST_HOST)')
end
pruebas.add_dependency(app)
# El reloj viaja dentro de la app del iPhone, no de la de Mac.
dep = app.add_dependency(reloj)
app.dependencies.find { |d| d.target == reloj }.platform_filter = 'ios'
copia = app.new_copy_files_build_phase('Embed Watch Content')
copia.symbol_dst_subfolder_spec = :products_directory
copia.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
b = copia.add_file_reference(reloj.product_reference); b.platform_filter = 'ios'; b.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
p.save
s = Xcodeproj::XCScheme.new
s.add_build_target(app); s.set_launch_target(app); s.add_test_target(pruebas)
s.save_as(p.path, 'AgendaFinanzas')
s2 = Xcodeproj::XCScheme.new
s2.add_build_target(reloj); s2.set_launch_target(reloj)
s2.save_as(p.path, 'AgendaReloj')
