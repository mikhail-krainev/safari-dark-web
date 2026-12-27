#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
// Uses public macOS 15.4 APIs by selector, so older Command Line Tools can compile it.
// The nonpersistent host and loopback fixture never install anything in Safari.
@interface NSObject (SDWTestWebExtensionAPI)
+ (void)extensionWithResourceBaseURL:(NSURL*)url completionHandler:(void (^)(id, NSError*))block;
+ (id)contextForExtension:(id)ext;
+ (id)nonPersistentConfiguration;
- (id)initWithConfiguration:(id)conf;
- (BOOL)loadExtensionContext:(id)ctx error:(NSError**)err;
- (BOOL)unloadExtensionContext:(id)ctx error:(NSError**)err;
- (void)setPermissionStatus:(NSInteger)status forPermission:(NSString*)key;
- (void)setPermissionStatus:(NSInteger)status forURL:(NSURL*)url;
- (NSArray*)errors;
- (NSDictionary*)manifest;
- (void)setWebExtensionController:(id)controller;
- (void)setDefaultWebsiteDataStore:(WKWebsiteDataStore*)ds;
- (void)setHasAccessToPrivateData:(BOOL)val;
- (WKWebViewConfiguration*)webViewConfiguration;
- (NSURL*)baseURL;
@end
static void spin(double secs) { [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:secs]]; }
static id js(WKWebView* v, NSString* s)
{
    __block id r;
    __block BOOL done = NO;
    [v evaluateJavaScript:s completionHandler:^(id ans, NSError* err) {r=ans;done=YES;if(err)NSLog(@"JS: %@",err.localizedDescription); }];
    for (int i = 0; !done && i < 150; i++)
        spin(.02);
    return r;
}
#define CHECK(x, s)            \
    if (!(x)) {                \
        NSLog(@"FAIL: %@", s); \
        return 2;              \
    }
int main(int argc, char** argv)
{
    @autoreleasepool {
        CHECK(argc == 4, @"usage: native_webextension absolute-zip version fixture-url");
        [NSApplication.sharedApplication setActivationPolicy:NSApplicationActivationPolicyProhibited];
        Class extensionClass = NSClassFromString(@"WKWebExtension");
        CHECK([extensionClass respondsToSelector:@selector(extensionWithResourceBaseURL:completionHandler:)],
            @"WKWebExtension requires macOS 15.4 or later.");
        __block BOOL done = NO;
        __block id ext;
        [extensionClass extensionWithResourceBaseURL:[NSURL fileURLWithPath:@(argv[1])] completionHandler:^(id v, NSError* err) {ext=v; done=YES; if(err)NSLog(@"%@",err); }];
        for (int i = 0; i < 200 && !done; i++)
            spin(.03);
        CHECK(ext, @"native resource parser failed");
        CHECK([[ext errors] count] == 0 && [[ext manifest][@"version"] isEqual:@(argv[2])], @"manifest/version");
        id ctx = [NSClassFromString(@"WKWebExtensionContext") contextForExtension:ext];
        id cfg = [NSClassFromString(@"WKWebExtensionControllerConfiguration") nonPersistentConfiguration];
        WKWebsiteDataStore* ds = [WKWebsiteDataStore nonPersistentDataStore];
        [cfg setDefaultWebsiteDataStore:ds];
        [ctx setHasAccessToPrivateData:YES];
        id controller = [[NSClassFromString(@"WKWebExtensionController") alloc] initWithConfiguration:cfg];
        NSURL* site = [NSURL URLWithString:@(argv[3])];
        const NSInteger grantedExplicitly = 3; // WKWebExtensionContextPermissionStatusGrantedExplicitly
        [ctx setPermissionStatus:grantedExplicitly forPermission:@"storage"];
        [ctx setPermissionStatus:grantedExplicitly forURL:site];
        NSError* err = nil;
        CHECK([controller loadExtensionContext:ctx error:&err], err);
        NSLog(@"native WKWebExtension archive parsed and loaded; version %@", [ext manifest][@"version"]);
        WKWebViewConfiguration* wc = [WKWebViewConfiguration new];
        wc.websiteDataStore = ds;
        [wc setWebExtensionController:controller];
        WKWebView* v = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 400, 300) configuration:wc];
        [v loadRequest:[NSURLRequest requestWithURL:site]];
        NSString* info = @"document.querySelector('main')? [document.documentElement.getAttribute('data-sdw-dark'),getComputedStyle(document.querySelector('main')).backgroundColor].join('|'):''";
        NSString* s = nil;
        for (int i = 0; i < 100; i++) {
            spin(.04);
            s = js(v, info);
            if ([s isEqual:@"black|rgb(0, 0, 0)"])
                break;
        }
        NSLog(@"page: %@ errors: %@", s, [ctx errors]);
        CHECK([s isEqual:@"black|rgb(0, 0, 0)"], @"packaged content did not darken local fixture");
        WKWebViewConfiguration* pc = [ctx webViewConfiguration];
        CHECK(pc, @"popup configuration missing");
        WKWebView* p = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 350, 320) configuration:pc];
        [p loadRequest:[NSURLRequest requestWithURL:[[ctx baseURL] URLByAppendingPathComponent:@"popup.html"]]];
        NSInteger n = 0;
        for (; n < 100; n++) {
            spin(.04);
            if ([js(p, @"document.querySelector('#global')?.disabled===false && typeof browser.storage.local.get==='function'") boolValue])
                break;
        }
        if (n == 100)
            NSLog(@"popup init: %@", js(p, @"document.body.innerText"));
        CHECK(n < 100, @"popup with real tabs and storage APIs did not initialize");
        for (NSArray* test in @[
                 @[ @"document.querySelector('[value=graphite]').click()", @"graphite|rgb(32, 32, 32)" ],
                 @[ @"document.querySelector('#global').click()", @"|rgb(255, 255, 255)" ],
                 @[ @"document.querySelector('#global').click()", @"graphite|rgb(32, 32, 32)" ],
                 @[ @"void browser.storage.local.set({'off:127.0.0.1':true})", @"|rgb(255, 255, 255)" ],
                 @[ @"void browser.storage.local.remove('off:127.0.0.1')", @"graphite|rgb(32, 32, 32)" ]
             ]) {
            js(p, test[0]);
            for (n = 0; n < 80; n++) {
                spin(.04);
                s = js(v, info);
                if ([s isEqual:test[1]])
                    break;
            }
            NSLog(@"popup -> page: %@", s);
            CHECK(n < 80, @"popup/storage did not propagate");
        }
        CHECK(![[ctx errors] count], @"native context reported runtime errors");
        CHECK([controller unloadExtensionContext:ctx error:&err], err);
        return 0;
    }
}
