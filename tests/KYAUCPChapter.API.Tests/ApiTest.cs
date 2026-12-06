using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using KYAUCPChapter.API.Auth;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace KYAUCPChapter.API.Tests;

[Collection(ApiCollection.Name)]
public abstract class ApiTest(ApiFixture fixture) : IAsyncLifetime
{
    protected const string ValidPassword = "Str0ng!Passw0rd";

    protected ApiFixture Fixture { get; } = fixture;

    public Task InitializeAsync() => Fixture.Database.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    protected HttpClient NewClient() => Fixture.Factory.CreateClient(new WebApplicationFactoryClientOptions
    {
        BaseAddress = new Uri("https://localhost"),
        AllowAutoRedirect = false
    });

    protected static async Task<string> GetAntiforgeryTokenAsync(HttpClient client)
    {
        var response = await client.GetFromJsonAsync<AntiforgeryTokenResponse>("/api/auth/antiforgery");
        return response!.RequestToken;
    }

    protected static async Task<HttpResponseMessage> PostAsync(HttpClient client, string url, object? body = null, string? antiforgeryToken = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(body ?? new { })
        };
        request.Headers.Add(SecurityServiceCollectionExtensions.AntiforgeryHeaderName, antiforgeryToken ?? await GetAntiforgeryTokenAsync(client));
        return await client.SendAsync(request);
    }

    protected static object Registration(string studentId, string password = ValidPassword, string fullName = "Anika Rahman", string batch = "52", string department = "CSE") =>
        new { fullName, studentId, batch, department, password };

    protected static async Task<HttpResponseMessage> RegisterAsync(HttpClient client, string studentId, string password = ValidPassword) =>
        await PostAsync(client, "/api/auth/register", Registration(studentId, password));

    protected static async Task<HttpResponseMessage> LoginAsync(HttpClient client, string identifier, string password = ValidPassword) =>
        await PostAsync(client, "/api/auth/login", new { identifier, password });

    protected async Task ApproveAsync(Guid studentUserId)
    {
        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<StudentDirectory>().ApproveAsync(studentUserId, Guid.CreateVersion7(), CancellationToken.None);
    }

    protected async Task<(HttpClient Client, Guid Id)> RegisteredStudentAsync(string studentId, string fullName = "Anika Rahman", bool approved = true, string batch = "52")
    {
        var client = NewClient();
        var registration = await PostAsync(client, "/api/auth/register", Registration(studentId, fullName: fullName, batch: batch));
        Assert.Equal(HttpStatusCode.Created, registration.StatusCode);
        var id = (await ReadJsonAsync(registration)).GetProperty("id").GetGuid();
        if (approved)
        {
            await ApproveAsync(id);
        }

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(client, studentId)).StatusCode);
        return (client, id);
    }

    protected async Task<HttpClient> SignedInStudentAsync(string studentId = "221-15-001", bool approved = true) =>
        (await RegisteredStudentAsync(studentId, approved: approved)).Client;

    protected async Task<HttpClient> SignedInOrganizerAsync(string email = "organizer@kyau.test")
    {
        await using (var scope = Fixture.Factory.Services.CreateAsyncScope())
        {
            var (result, _) = await scope.ServiceProvider.GetRequiredService<AccountService>()
                .CreateOrganizerAsync("Club Organizer", email, ValidPassword, CancellationToken.None);
            Assert.True(result.Succeeded);
        }

        var client = NewClient();
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(client, email)).StatusCode);
        return client;
    }

    protected static async Task<HttpResponseMessage> SendJsonAsync(HttpClient client, HttpMethod method, string url, object body) =>
        await SendRawJsonAsync(client, method, url, JsonSerializer.Serialize(body));

    protected static async Task<HttpResponseMessage> SendRawJsonAsync(HttpClient client, HttpMethod method, string url, string json)
    {
        var request = new HttpRequestMessage(method, url) { Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json") };
        request.Headers.Add(SecurityServiceCollectionExtensions.AntiforgeryHeaderName, await GetAntiforgeryTokenAsync(client));
        return await client.SendAsync(request);
    }

    protected static async Task<HttpResponseMessage> DeleteAsync(HttpClient client, string url)
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, url);
        request.Headers.Add(SecurityServiceCollectionExtensions.AntiforgeryHeaderName, await GetAntiforgeryTokenAsync(client));
        return await client.SendAsync(request);
    }

    protected static async Task<string?> DetailAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("detail").GetString();
    }

    protected static async Task<JsonElement> ReadJsonAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    protected static async Task<IReadOnlyList<string>> ErrorKeysAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return [.. (await ReadJsonAsync(response)).GetProperty("errors").EnumerateObject().Select(p => p.Name)];
    }
}
