using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Notices;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Notices;

public sealed class NoticeTests
{
    private static readonly Guid Organizer = Guid.NewGuid();

    [Fact]
    public void Publishing_trims_the_content_and_records_the_author_and_time()
    {
        var notice = Notice.Publish("  Practice session on Friday ", "\nRoom 301, 3 PM.\n", Organizer, Now);

        Assert.Equal(("Practice session on Friday", "Room 301, 3 PM.", Organizer, Now, (DateTime?)null), (notice.Title, notice.Body, notice.AuthorUserId, notice.PublishedAt, notice.UpdatedAt));
    }

    [Fact]
    public void Pinning_keeps_the_first_pin_time_until_the_notice_is_unpinned()
    {
        var notice = Notice.Publish("Rules", "Read them.", Organizer, Now);
        Assert.False(notice.IsPinned);

        notice.Pin(Now.AddHours(1));
        notice.Pin(Now.AddHours(2));
        Assert.Equal((true, (DateTime?)Now.AddHours(1)), (notice.IsPinned, notice.PinnedAt));

        notice.Unpin();
        Assert.Equal((false, (DateTime?)null), (notice.IsPinned, notice.PinnedAt));
    }

    [Fact]
    public void Editing_replaces_the_content_and_keeps_the_publication_time()
    {
        var notice = Notice.Publish("Practice session", "Room 301.", Organizer, Now);

        notice.Edit("Practice session moved", "Room 402.", Now.AddHours(2));

        Assert.Equal(("Practice session moved", "Room 402.", Now, (DateTime?)Now.AddHours(2)), (notice.Title, notice.Body, notice.PublishedAt, notice.UpdatedAt));
    }

    [Theory]
    [InlineData(" ", "Body", "Title is required.")]
    [InlineData("Title", "", "Body is required.")]
    public void Title_and_body_are_required(string title, string body, string message)
    {
        Assert.Equal(message, Assert.Throws<DomainException>(() => Notice.Publish(title, body, Organizer, Now)).Message);
    }

    [Fact]
    public void Title_and_body_have_length_limits()
    {
        var notice = Notice.Publish(new string('t', FieldLengths.NoticeTitle), new string('b', FieldLengths.NoticeBody), Organizer, Now);

        Assert.Throws<DomainException>(() => notice.Edit(new string('t', FieldLengths.NoticeTitle + 1), "Body", Now));
        Assert.Throws<DomainException>(() => notice.Edit("Title", new string('b', FieldLengths.NoticeBody + 1), Now));
    }
}
