using System.Net;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace KYAUCPChapter.API.Tests;

public sealed class StudentPasswordChangeTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Change = "/api/auth/change-password";
    private const string NewPassword = "NewPass2026";

    [Fact]
    public async Task Changing_the_password_keeps_this_session_and_signs_out_the_others()
    {
        using var factory = Fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.Configure<SecurityStampValidatorOptions>(options => options.ValidationInterval = TimeSpan.Zero)));
        HttpClient Client() => factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });

        await RegisteredStudentAsync("221-15-001");
        var here = Client();
        var elsewhere = Client();
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(here, "221-15-001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(elsewhere, "221-15-001")).StatusCode);

        Assert.Equal(["CurrentPassword"], await ErrorKeysAsync(await PostAsync(here, Change, new { currentPassword = "Wrong2026x", newPassword = NewPassword })));
        Assert.Equal(HttpStatusCode.OK, (await elsewhere.GetAsync("/api/me/profile")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(here, Change, new { currentPassword = ValidPassword, newPassword = NewPassword })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await here.GetAsync("/api/me/profile")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await elsewhere.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(Client(), "221-15-001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(Client(), "221-15-001", NewPassword)).StatusCode);
    }
}
