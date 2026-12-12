#import <Cocoa/Cocoa.h>
#import <SafariServices/SafariServices.h>

int main(void) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app activate];
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"Safari Dark Web";
        alert.informativeText = @"Enable Safari Dark Web in Safari Extensions and allow website access. Use the moon button to change the theme. You can close this app afterwards.";
        [alert addButtonWithTitle:@"Safari Settings"];
        [alert addButtonWithTitle:@"Close"];
        if ([alert runModal] != NSAlertFirstButtonReturn) return 0;
        NSString *identifier = [NSBundle.mainBundle.bundleIdentifier stringByAppendingString:@".Extension"];
        [SFSafariApplication showPreferencesForExtensionWithIdentifier:identifier completionHandler:^(NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (error) {
                    NSAlert *notice = [NSAlert new];
                    notice.messageText = @"Could not open extension settings";
                    notice.informativeText = @"Check Extensions in Safari Settings. For a build without an Apple certificate, use Add Temporary Extension in Developer settings and select the extension ZIP.";
                    [notice runModal];
                }
                [NSApp terminate:nil];
            });
        }];
        [app run];
    }
    return 0;
}
