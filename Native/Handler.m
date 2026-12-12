#import <Foundation/Foundation.h>

@interface SafariDarkWebHandler : NSObject <NSExtensionRequestHandling>
@end

@implementation SafariDarkWebHandler
- (void)beginRequestWithExtensionContext:(NSExtensionContext *)context {
    [context completeRequestReturningItems:@[] completionHandler:nil];
}
@end
